import { ChatProvider } from '@/features/chat';
import { OfficeView } from '../office-view';

export function OfficePage() {
  return (
    <ChatProvider>
      <OfficeView />
    </ChatProvider>
  );
}
