import { cn } from '@/utils/cn';
import './rich-content.css';

export function RichContent({ html, className }: { html: string; className?: string }) {
  return <div className={cn('news-rich', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
