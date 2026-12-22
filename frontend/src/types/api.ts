export interface IProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
  [extension: string]: unknown;
}

export interface IPaged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface IPageQuery {
  page: number;
  pageSize: number;
}
