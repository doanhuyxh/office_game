import { canAccessPage } from '@/config/access';
import { PATHS } from '@/config/paths';
import { useMe } from '@/features/auth';
import { useMyProfile } from '@/features/profile';
import { SOCIAL_PATHS } from '@/config/social-platforms';
import { useFacebookPages } from '@/features/social';
import { useYouTubeChannels } from '@/features/assets';
import { NAVIGATION, type NavGroup } from './navigation';

export function useNavigation(): NavGroup[] {
  const { data: me } = useMe();
  const { data: profile } = useMyProfile();
  const isHr = !!me?.roles.some((r) => r === 'admin' || r === 'hr');
  const { data: socialPages } = useFacebookPages(!!me && !isHr);
  const { data: ytChannels } = useYouTubeChannels(!!me && !isHr);
  const holdsSocial = (socialPages?.length ?? 0) > 0 || (ytChannels?.items.length ?? 0) > 0;
  const visible = (to: string) => canAccessPage(me?.roles, to) && (to !== PATHS.profile || !!profile)
    && (!SOCIAL_PATHS.includes(to) || isHr || holdsSocial);
  return NAVIGATION.map((g) => ({ ...g, items: g.items.filter((n) => visible(n.to)) })).filter((g) => g.items.length > 0);
}
