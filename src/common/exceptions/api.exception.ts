import { HttpException } from '@nestjs/common';

import { ApiExceptionBody } from './api-exception.types';

export class ApiException extends HttpException {
  constructor(status: number, body: ApiExceptionBody) {
    super(body, status);
  }
}
