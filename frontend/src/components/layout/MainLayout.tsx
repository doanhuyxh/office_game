import { Outlet } from '@tanstack/react-router';
import { SidebarInset, SidebarProvider } from '@/components/common/sidebar';
import { CheckReminder } from '@/features/attendance';
import { ChatProvider } from '@/features/chat';
import { usePushForeground } from '@/features/notifications';
import { SearchProvider } from '@/context/search-provider';
import { AppSidebar } from './AppSidebar';
import { Header } from './Header';

const sidebarOpen = () => !document.cookie.split('; ').includes('sidebar_state=false');

export function MainLayout() {
  usePushForeground();
  return (
    <SearchProvider>
      <ChatProvider>
        <SidebarProvider defaultOpen={sidebarOpen()}>
          <AppSidebar />
          <SidebarInset className="@container/content">
            <Header />
            <CheckReminder variant="band" />
            <main className="flex flex-1 flex-col gap-4 px-4 py-6 sm:gap-6 @3xl/content:px-6 @7xl/content:px-8">
              <Outlet />
            </main>
          </SidebarInset>
        </SidebarProvider>
      </ChatProvider>
    </SearchProvider>
  );
}
