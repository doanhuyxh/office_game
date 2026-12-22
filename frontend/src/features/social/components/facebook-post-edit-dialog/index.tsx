import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { Spinner } from '@/components/feedback/Spinner';
import { useFacebookPages } from '../../hooks/useFacebook';
import type { IFacebookPost } from '../../types/facebook.types';
import { FacebookPostComposer } from '../facebook-post-composer';

export function FacebookPostEditDialog({ post, open, onOpenChange }: { post: IFacebookPost; open: boolean; onOpenChange: (v: boolean) => void }) {
  const pages = useFacebookPages(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Sửa bài đã hẹn</DialogTitle>
          <DialogDescription>Chỉ sửa được khi chưa trang nào được gửi lên Facebook. Bỏ trang hoặc ảnh / video ở đây sẽ xoá khỏi bài.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {pages.isLoading ? <Spinner /> : (
            <FacebookPostComposer key={post.id} pages={pages.data ?? []} post={post} onDone={() => onOpenChange(false)} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
