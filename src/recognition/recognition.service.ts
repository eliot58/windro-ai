import { setTimeout as sleep } from 'node:timers/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import sharp from 'sharp';

import { JobQueue } from '../common/job-queue';
import llmConfig from '../config/llm.config';
import {
  CONCURRENT_BLOCKS,
  CONCURRENT_JOBS,
  DOCUMENT_USER_PROMPT,
  MAX_PHOTO_SIDE,
  PHOTO_USER_PROMPT,
  PRIMARY_MODEL_ATTEMPTS,
  RETRY_DELAY_MS,
} from './constants/recognition.constants';
import { DocumentReader } from './document-reader';
import { HandwrittenOpeningsService } from './handwritten-openings.service';
import { LlmClient } from './llm.client';
import { OpeningClassifierService } from './opening-classifier.service';
import { PromptsService } from '../prompts/prompts.service';
import { RecognitionError } from './recognition.error';
import {
  AdditionalItem,
  Candidate,
  DocumentBlock,
  DocumentType,
  OrderFile,
  OrderItem,
  RecognitionResult,
} from './recognition.types';
import {
  extractAdditionalItemsFromDocx,
  extractAdditionalItemsFromPages,
} from './utils/additional-items.utils';
import { parseMosquitoNets } from './utils/mosquito-net.utils';
import {
  deduplicateAcrossBlocks,
  isNonstandard,
  replaceNonstandard,
} from './utils/order-normalizer.utils';
import {
  buildPhotoAdditionalItems,
  feedbackPrompt,
  postprocessBlockItems,
  postprocessPhotoItems,
} from './utils/order-postprocess.utils';
import { CloudBlock, mergeClouds, readCloud } from './utils/cloud.utils';
import { finalizeEntranceDoor } from './utils/entrance-door.utils';
import {
  sanitizeOrderItems,
  validateOrderItems,
} from './utils/order-validator.utils';

@Injectable()
export class RecognitionService {
  private readonly logger = new Logger(RecognitionService.name);
  private readonly jobs = new JobQueue(CONCURRENT_JOBS);

  constructor(
    private readonly reader: DocumentReader,
    private readonly llm: LlmClient,
    private readonly openings: OpeningClassifierService,
    private readonly handwritten: HandwrittenOpeningsService,
    @Inject(llmConfig.KEY)
    private readonly config: ConfigType<typeof llmConfig>,
    private readonly prompts: PromptsService,
  ) {}

  recognize(file: OrderFile): Promise<RecognitionResult> {
    return this.jobs.run(() =>
      file.kind === 'photo'
        ? this.processPhoto(file.content)
        : this.processDocument(file.content, file.extension),
    );
  }

  private async processDocument(
    file: Buffer,
    extension: string,
  ): Promise<RecognitionResult> {
    const pdf = await this.reader.toPdf(file, extension);
    const { blocks, fullText, pageTexts } = await this.reader.read(pdf);
    if (!blocks.length) {
      throw new RecognitionError('документ не похож на заявку');
    }

    const mosquitoNets = parseMosquitoNets(fullText);
    const queue = new JobQueue(CONCURRENT_BLOCKS);
    const failedBlocks: number[] = [];
    const extractBlock = async (block: DocumentBlock): Promise<CloudBlock> => {
      const candidate = await this.askUntilValid(
        this.config.documentModel,
        this.prompts.get('document'),
        DOCUMENT_USER_PROMPT,
        [block.image],
        (raw) => postprocessBlockItems(raw, block, mosquitoNets),
      );
      if (candidate) {
        const items = this.finalizeCandidate(candidate);
        if (items.length === 1 && !isNonstandard(items[0])) {
          await this.openings.correct(items[0], block.image);
        }
        return { items, cloud: readCloud(candidate.raw) };
      }

      failedBlocks.push(block.blockNumber);
      return { items: [], cloud: '' };
    };
    const perBlock = await Promise.all(
      blocks.map((block) => queue.run(() => extractBlock(block))),
    );

    if (failedBlocks.length) {
      throw new RecognitionError(
        `не удалось прочитать изделие №${failedBlocks.sort((a, b) => a - b).join(', №')}, отправьте заявку ещё раз`,
      );
    }

    const blockItems = perBlock.map(({ items }) => items);
    const items =
      blocks[0].documentType === DocumentType.Image
        ? deduplicateAcrossBlocks(blockItems)
        : blockItems.flat();
    if (!items.length) {
      throw new RecognitionError('изделия не найдены');
    }

    return {
      orderItems: replaceNonstandard(items),
      addOrderitems: await this.readAdditionalItems(
        file,
        extension,
        pageTexts,
        pdf,
        items,
      ),
      cloud: mergeClouds(perBlock, items),
    };
  }

  private async processPhoto(file: Buffer): Promise<RecognitionResult> {
    const image = await sharp(file)
      .rotate()
      .resize(MAX_PHOTO_SIDE, MAX_PHOTO_SIDE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();

    const candidate = await this.askUntilValid(
      this.config.photoModel,
      this.prompts.get('photo'),
      PHOTO_USER_PROMPT,
      [image],
      postprocessPhotoItems,
    );
    const items = candidate ? this.finalizeCandidate(candidate) : [];
    if (!candidate || !items.length) {
      throw new RecognitionError('изделия не найдены');
    }
    await this.handwritten.correct(items, image);
    items.forEach(finalizeEntranceDoor);

    return {
      orderItems: replaceNonstandard(items),
      addOrderitems: buildPhotoAdditionalItems(
        candidate.raw.addOrderitems,
        items,
      ),
      cloud: readCloud(candidate.raw),
    };
  }

  private async readAdditionalItems(
    file: Buffer,
    extension: string,
    pageTexts: string[],
    pdf: Buffer,
    orderItems: OrderItem[],
  ): Promise<AdditionalItem[]> {
    if (extension === '.docx') {
      try {
        const items = await extractAdditionalItemsFromDocx(file);
        if (items.length) return buildPhotoAdditionalItems(items, orderItems);
      } catch (error) {
        this.logger.warn(`DOCX не разобран: ${String(error)}`);
      }
    }
    const localItems = extractAdditionalItemsFromPages(pageTexts);
    if (localItems.length)
      return buildPhotoAdditionalItems(localItems, orderItems);

    const pages = await this.reader.renderPages(pdf);
    const additions: unknown[] = [];
    for (const [pageIndex, image] of pages.entries()) {
      const attempts = [
        ...Array<string>(PRIMARY_MODEL_ATTEMPTS).fill(this.config.photoModel),
        this.config.fallbackModel,
      ];
      let found = false;
      for (const [index, model] of attempts.entries()) {
        if (index > 0) await sleep(RETRY_DELAY_MS);
        let raw: Record<string, unknown> | null;
        try {
          raw = await this.llm.extract({
            model,
            systemPrompt: this.prompts.get('photo'),
            userPrompt:
              'Извлеки только дополнительные материалы со всей страницы (например, подоконники, отливы и комплектующие), не изделия, окна или двери. Верни JSON с массивом addOrderitems, даже если он пуст; укажи name, qu и при наличии thick и width.',
            images: [image],
          });
        } catch (error) {
          this.logger.warn(`Страница ${pageIndex + 1}: ${String(error)}`);
          continue;
        }
        if (!raw || !Array.isArray(raw.addOrderitems)) continue;
        additions.push(...raw.addOrderitems);
        found = true;
        break;
      }
      if (!found) {
        throw new RecognitionError(
          `не удалось прочитать дополнительные материалы на странице ${pageIndex + 1}`,
        );
      }
    }
    return buildPhotoAdditionalItems(additions, orderItems);
  }

  private async askUntilValid(
    model: string,
    systemPrompt: string,
    userPrompt: string,
    images: Buffer[],
    postprocess: (raw: OrderItem[]) => OrderItem[],
  ): Promise<Candidate | null> {
    const attempts = [
      ...Array<string>(PRIMARY_MODEL_ATTEMPTS).fill(model),
      this.config.fallbackModel,
    ];
    let best: Candidate | null = null;

    for (const [index, attemptModel] of attempts.entries()) {
      if (index > 0) await sleep(RETRY_DELAY_MS);

      const raw = await this.llm.extract({
        model: attemptModel,
        systemPrompt,
        userPrompt: feedbackPrompt(userPrompt, best?.errors ?? []),
        images,
      });
      if (!raw || !Array.isArray(raw.orderItems)) continue;

      const items = postprocess(raw.orderItems as OrderItem[]);
      const standard = items.filter((item) => !isNonstandard(item));
      const errors = standard.length ? validateOrderItems(standard) : [];
      if (!best || errors.length < best.errors.length) {
        best = { raw, items, errors };
      }
      if (!errors.length) return best;
      this.logger.warn(
        `${attemptModel}: попытка ${index + 1}, нарушений: ${errors.length}: ${errors.slice(0, 3).join('; ')}`,
      );
    }
    return best;
  }

  private finalizeCandidate(candidate: Candidate): OrderItem[] {
    if (!candidate.errors.length) return candidate.items;

    this.logger.warn(
      `Валидный формат не получен, нарушений: ${candidate.errors.length}`,
    );
    return candidate.items.map((item) =>
      isNonstandard(item) ? item : sanitizeOrderItems([item])[0],
    );
  }
}
