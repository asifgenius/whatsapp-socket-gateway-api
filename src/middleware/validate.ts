import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';

import AppError from '../errors/AppError';

type ValidationErrorDetail = {
  message: string;
  path: PropertyKey[];
};

const validate =
  (schema: ZodTypeAny) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const details: ValidationErrorDetail[] = result.error.issues.map((issue) => ({
        message: issue.message,
        path: issue.path
      }));
      next(new AppError('Request validation failed.', 400, details));
      return;
    }

    req.body = result.data;
    next();
  };

export = validate;
