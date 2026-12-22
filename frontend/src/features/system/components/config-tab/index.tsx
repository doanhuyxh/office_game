import { useTabParam } from '@/hooks/useTabParam';
import { CONFIG_SECTION_IDS, CONFIG_SECTIONS, DEFAULT_CONFIG_SECTION } from '../../utils/config-sections';
import { ConfigNav } from '../config-nav';

export function ConfigTab() {
  const [section, setSection] = useTabParam(DEFAULT_CONFIG_SECTION, CONFIG_SECTION_IDS, { param: 'section' });
  const current = CONFIG_SECTIONS.find((s) => s.id === section) ?? CONFIG_SECTIONS[0];
  return (
    <div className="grid min-w-0 gap-4 @3xl/content:grid-cols-[14rem_minmax(0,1fr)] @3xl/content:gap-6" data-testid="config-tab">
      <ConfigNav value={current.id} onChange={setSection} />
      <section className="min-w-0" aria-label={current.label} data-testid={`config-section-${current.id}`} key={current.id}>
        {current.render()}
      </section>
    </div>
  );
}
