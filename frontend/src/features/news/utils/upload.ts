import { newsApi } from '../api/news.api';
import type { IUploadTicket } from '../types/news.types';

/* PUT presigned thẳng lên S3 từ trình duyệt: bucket phải bật CORS cho PUT từ domain app. */
export function putToS3(ticket: IUploadTicket, file: File, onProgress: (ratio: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', ticket.url);
    xhr.setRequestHeader('Content-Type', ticket.contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Kho S3 từ chối file (HTTP ${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Không gửi được file lên kho S3 (mạng lỗi hoặc bucket chưa bật CORS)'));
    xhr.send(file);
  });
}

export async function uploadFile(file: File, onProgress: (ratio: number) => void, forComment = false): Promise<string> {
  const ticket = await newsApi.upload(file, forComment);
  await putToS3(ticket, file, onProgress);
  return ticket.id;
}
