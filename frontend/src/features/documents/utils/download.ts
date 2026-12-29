export function downloadInFrame(url: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = url;
  document.body.appendChild(frame);
  // Chrome không báo sự kiện khi iframe nhận file attachment; gỡ iframe sớm sẽ huỷ lượt tải đang chờ phản hồi.
  setTimeout(() => frame.remove(), 5 * 60_000);
  return new Promise((resolve) => setTimeout(resolve, 600));
}
