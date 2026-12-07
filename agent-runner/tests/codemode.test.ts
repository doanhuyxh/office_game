// MCP Code Mode cho phiên chat / họp (TEST-273): runner.mcp_codemode, URL MCP có codemode=1, đoạn prompt Code Mode, doctor kiểm máy chủ.
import { describe, expect, test } from 'bun:test';
import { codeModeFor, ConfigError, parseConfig } from '../src/config';
import { checkCodeMode } from '../src/doctor/agent';
import { Report } from '../src/doctor/finding';
import type { OfficeHubClient } from '../src/hub/client';
import { mcpConfig } from '../src/prompt';
import { chatPrompt } from '../src/prompt/chat';
import { meetingPrompt } from '../src/prompt/meeting';
import { baseRaw } from './fixtures/config';

const withCodeMode = (value: unknown) => {
  const r: any = baseRaw();
  r.runner.mcp_codemode = value;
  return r;
};

describe('runner.mcp_codemode', () => {
  test('mặc định tắt', () => {
    const c = parseConfig(baseRaw());
    expect(c.mcpCodeMode).toEqual([]);
    expect(codeModeFor(c, 'chat')).toBe(false);
  });

  test('[chat, meeting] → bật đúng loại phiên, không phân biệt hoa thường, bỏ trùng; task không bật', () => {
    const c = parseConfig(withCodeMode(['chat', ' Meeting ', 'chat']));
    expect(c.mcpCodeMode).toEqual(['chat', 'meeting']);
    expect(codeModeFor(c, 'chat')).toBe(true);
    expect(codeModeFor(c, 'meeting')).toBe(true);
    expect(codeModeFor(c, 'task')).toBe(false);
    expect(parseConfig(withCodeMode([])).mcpCodeMode).toEqual([]);
  });

  test('sai kiểu / loại phiên lạ → lỗi cấu hình', () => {
    for (const bad of ['chat', true, ['task'], ['chat', 'follow']]) {
      expect(() => parseConfig(withCodeMode(bad))).toThrow(ConfigError);
      try {
        parseConfig(withCodeMode(bad));
      } catch (e) {
        expect((e as ConfigError).problems.join('\n')).toContain('runner.mcp_codemode');
      }
    }
  });
});

describe('mcpConfig + prompt', () => {
  test('codemode=1 cạnh profile; tắt thì URL như cũ', () => {
    expect(mcpConfig('http://x/mcp', 'chat', true).mcpServers.officehub.url).toBe(
      'http://x/mcp?profile=chat&codemode=1',
    );
    expect(mcpConfig('https://x/mcp?a=1', 'meeting', true).mcpServers.officehub.url).toBe(
      'https://x/mcp?a=1&profile=meeting&codemode=1',
    );
    expect(mcpConfig('http://x/mcp', 'chat', false).mcpServers.officehub.url).toBe('http://x/mcp?profile=chat');
    expect(JSON.stringify(mcpConfig('http://x/mcp', 'chat', true))).toContain('${OFFICEHUB_TOKEN}');
  });

  test('prompt chat / họp: đoạn Code Mode chỉ khi bật, nêu tool đọc chính + tool ghi vẫn gọi trực tiếp', () => {
    const chat = chatPrompt('NV120', 'office', false, true);
    expect(chat).toContain('CODE MODE');
    expect(chat).toContain('execute');
    expect(chat).toContain('search_tools');
    expect(chat).toContain('officehub.read_chat({');
    expect(chat).toContain('mark_chat_read');
    expect(chat).toContain('KHÔNG đặt trong execute');
    expect(chat).toContain('send_chat_message office'); // bước trả lời vẫn là tool gọi trực tiếp
    const meeting = meetingPrompt('NV120', 'sess-1', false, true);
    expect(meeting).toContain('CODE MODE');
    expect(meeting).toContain('get_my_meeting, get_my_role, read_chat');
    expect(meeting).toContain('speak_in_meeting');
    for (const p of [chatPrompt('NV120', 'office', false), meetingPrompt('NV120', 'sess-1', false)])
      expect(p).not.toContain('CODE MODE');
  });
});

describe('doctor: máy chủ có Code Mode không', () => {
  const hub = (byProfile: Record<string, string[]>) => {
    const calls: Record<string, string>[] = [];
    const toolNames = async (q: Record<string, string>) => {
      calls.push(q);
      return byProfile[q.profile!] ?? [];
    };
    return Object.assign({ toolNames } as unknown as OfficeHubClient, { calls });
  };

  test('có execute + search_tools → ok, giữ nguyên cấu hình; hỏi đúng ?profile=…&codemode=1', async () => {
    const config = parseConfig(withCodeMode(['chat', 'meeting']));
    const h = hub({ chat: ['search_tools', 'execute', 'send_chat_message'], meeting: ['search_tools', 'execute'] });
    const report = new Report('NV120');
    await checkCodeMode({ config, hub: h }, report);
    expect(h.calls).toEqual([
      { profile: 'chat', codemode: '1' },
      { profile: 'meeting', codemode: '1' },
    ]);
    expect(report.findings.map((f) => f.level)).toEqual(['ok']);
    expect(config.mcpCodeMode).toEqual(['chat', 'meeting']);
  });

  test('máy chủ bản cũ (không execute) → cảnh báo + tạm tắt Code Mode cho phiên đó, agent không bị tắt', async () => {
    const config = parseConfig(withCodeMode(['chat', 'meeting']));
    const ref = config.mcpCodeMode;
    const report = new Report('NV120');
    const h = hub({ chat: ['read_chat', 'send_chat_message'], meeting: ['search_tools', 'execute'] });
    await checkCodeMode({ config, hub: h }, report);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]!.level).toBe('warn');
    expect(report.findings[0]!.text).toContain('tạm tắt Code Mode cho phiên chat');
    expect(config.mcpCodeMode).toEqual(['meeting']);
    expect(ref).toBe(config.mcpCodeMode); // sửa tại chỗ — nơi đang giữ mảng cũng thấy
    expect(codeModeFor(config, 'chat')).toBe(false);
  });
});
