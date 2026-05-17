/**
 * AgentLoader 单元测试
 *
 * 覆盖：
 * - 正常加载流程（SOUL.md + IDENTITY.md + skills + memory）
 * - 配置文件缺失的边界处理
 * - 角色推断逻辑
 * - 名称提取逻辑
 * - skills / memory 目录不存在时的优雅降级
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { join } from 'node:path';
import { AgentLoader } from '../agent/agent-loader.js';

// ── 辅助：在 fs/promises 层打桩，避免真实文件系统依赖 ─────────────────────

vi.mock('node:fs/promises', () => {
  const data: Record<string, string> = {};
  const dirs: Record<string, string[]> = {};

  return {
    readFile: vi.fn(async (p: string, _enc: string) => {
      const key = p.replace(/\\/g, '/');
      if (key in data) return data[key];
      const e = new Error(`ENOENT: ${p}`) as NodeJS.ErrnoException;
      e.code = 'ENOENT';
      throw e;
    }),
    writeFile: vi.fn(async () => {}),
    appendFile: vi.fn(async () => {}),
    mkdir: vi.fn(async () => {}),
    readdir: vi.fn(async (p: string, opts?: any) => {
      const key = p.replace(/\\/g, '/');
      if (!(key in dirs)) {
        const e = new Error(`ENOENT: ${p}`) as NodeJS.ErrnoException;
        e.code = 'ENOENT';
        throw e;
      }
      const entries = dirs[key];
      if (opts?.withFileTypes) {
        return entries.map((name: string) => ({
          name,
          isDirectory: () => !name.includes('.'),
          isFile: () => name.includes('.'),
        }));
      }
      return entries;
    }),
    stat: vi.fn(async (p: string) => {
      const key = p.replace(/\\/g, '/');
      if (key in data || key in dirs) {
        return {
          isDirectory: () => key in dirs,
          isFile: () => key in data,
          size: data[key]?.length ?? 0,
          mtime: new Date(),
        };
      }
      const e = new Error(`ENOENT: ${p}`) as NodeJS.ErrnoException;
      e.code = 'ENOENT';
      throw e;
    }),
    // 暴露用于注入测试数据的辅助对象
    __data: data,
    __dirs: dirs,
  };
});

/** 设置文件数据和目录条目（帮助函数） */
async function setupMockFs(
  data: Record<string, string>,
  dirs: Record<string, string[]>,
) {
  const mod = await import('node:fs/promises') as any;
  // 清空并重新注入
  Object.keys(mod.__data).forEach((k) => delete mod.__data[k]);
  Object.keys(mod.__dirs).forEach((k) => delete mod.__dirs[k]);
  Object.assign(mod.__data, data);
  Object.assign(mod.__dirs, dirs);
}

const AGENTS_DIR = '/agents';

// ── 测试数据 ────────────────────────────────────────────────────────────────

const PROGRAMMER_SOUL = `# SOUL.md — 程序员

## 性格

工匠。
`;

const PROGRAMMER_IDENTITY = `# IDENTITY.md — 程序员

## 定位

一线程序员。
`;

const SECRETARY_SOUL = `# SOUL.md — 秘书

## 性格

协调者。
`;

const SECRETARY_IDENTITY = `# IDENTITY.md — Secretary

## 定位

任务调度。
`;

const ARCHITECT_SOUL = `# SOUL.md — 架构师`;
const ARCHITECT_IDENTITY = `# IDENTITY.md — Architect`;

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('AgentLoader', () => {
  let loader: AgentLoader;

  beforeEach(() => {
    loader = new AgentLoader(AGENTS_DIR);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ─── load() ──────────────────────────────────────────────────────────────

  describe('load()', () => {
    it('应正确加载包含 SOUL.md 和 IDENTITY.md 的 Agent', async () => {
      await setupMockFs(
        {
          '/agents/programmer/SOUL.md': PROGRAMMER_SOUL,
          '/agents/programmer/IDENTITY.md': PROGRAMMER_IDENTITY,
        },
        {
          '/agents/programmer': ['SOUL.md', 'IDENTITY.md'],
          '/agents': ['programmer'],
        },
      );

      const def = await loader.load('programmer');

      expect(def.id).toBe('programmer');
      expect(def.role).toBe('programmer');
      expect(def.name).toBe('程序员');
      expect(def.soul).toBe(PROGRAMMER_SOUL);
      expect(def.identity).toBe(PROGRAMMER_IDENTITY);
      expect(def.status).toBe('active');
      expect(def.skills).toEqual([]);
    });

    it('SOUL.md 不存在时应抛出错误', async () => {
      await setupMockFs(
        {
          '/agents/ghost/IDENTITY.md': PROGRAMMER_IDENTITY,
        },
        {
          '/agents/ghost': ['IDENTITY.md'],
        },
      );

      await expect(loader.load('ghost')).rejects.toThrow(/SOUL\.md not found/);
    });

    it('IDENTITY.md 不存在时应抛出错误', async () => {
      await setupMockFs(
        {
          '/agents/ghost/SOUL.md': PROGRAMMER_SOUL,
        },
        {
          '/agents/ghost': ['SOUL.md'],
        },
      );

      await expect(loader.load('ghost')).rejects.toThrow(/IDENTITY\.md not found/);
    });

    it('SOUL.md 和 IDENTITY.md 都不存在时应抛出错误', async () => {
      await setupMockFs({}, {
        '/agents/empty': [],
      });

      await expect(loader.load('empty')).rejects.toThrow(/SOUL\.md not found/);
    });

    it('loadSkills: false 时不加载技能', async () => {
      await setupMockFs(
        {
          '/agents/programmer/SOUL.md': PROGRAMMER_SOUL,
          '/agents/programmer/IDENTITY.md': PROGRAMMER_IDENTITY,
        },
        {
          '/agents/programmer': ['SOUL.md', 'IDENTITY.md', 'skills'],
          '/agents/programmer/skills': ['my-skill'],
          '/agents/programmer/skills/my-skill': ['SKILL.md'],
        },
      );

      const def = await loader.load('programmer', { loadSkills: false });
      expect(def.skills).toHaveLength(0);
    });

    it('memoryDir 字段应指向 memory/ 子目录', async () => {
      await setupMockFs(
        {
          '/agents/programmer/SOUL.md': PROGRAMMER_SOUL,
          '/agents/programmer/IDENTITY.md': PROGRAMMER_IDENTITY,
        },
        { '/agents/programmer': ['SOUL.md', 'IDENTITY.md'] },
      );

      const def = await loader.load('programmer');
      expect(def.memoryDir).toContain('memory');
      expect(def.memoryDir).toContain('programmer');
    });
  });

  // ─── 角色推断 ─────────────────────────────────────────────────────────────

  describe('inferRole()', () => {
    const cases: Array<[string, string, string]> = [
      ['secretary', SECRETARY_SOUL, SECRETARY_IDENTITY],
      ['architect', ARCHITECT_SOUL, ARCHITECT_IDENTITY],
      ['hr', ARCHITECT_SOUL, '# IDENTITY.md — HR'],
      ['auditor', ARCHITECT_SOUL, '# IDENTITY.md — Auditor'],
      ['programmer', PROGRAMMER_SOUL, PROGRAMMER_IDENTITY],
    ];

    for (const [agentId, soul, identity] of cases) {
      it(`agentId="${agentId}" 应推断为 role="${agentId}"`, async () => {
        await setupMockFs(
          {
            [`/agents/${agentId}/SOUL.md`]: soul,
            [`/agents/${agentId}/IDENTITY.md`]: identity,
          },
          { [`/agents/${agentId}`]: ['SOUL.md', 'IDENTITY.md'] },
        );

        const def = await loader.load(agentId);
        expect(def.role).toBe(agentId === 'hr' ? 'hr' : agentId);
      });
    }

    it('未知 agentId 回退为 worker', async () => {
      await setupMockFs(
        {
          '/agents/unknown-bot/SOUL.md': '# SOUL.md — Bot',
          '/agents/unknown-bot/IDENTITY.md': '# IDENTITY.md — Unknown',
        },
        { '/agents/unknown-bot': ['SOUL.md', 'IDENTITY.md'] },
      );

      const def = await loader.load('unknown-bot');
      expect(def.role).toBe('worker');
    });
  });

  // ─── loadSkills() ─────────────────────────────────────────────────────────

  describe('loadSkills()', () => {
    it('skills/ 目录不存在时返回空数组', async () => {
      await setupMockFs({}, {});

      const skills = await loader.loadSkills('no-skills-agent');
      expect(skills).toEqual([]);
    });

    it('正确加载 SKILL.md 并提取名称', async () => {
      await setupMockFs(
        {
          '/agents/programmer/skills/my-skill/SKILL.md':
            '# MySkill — 示例技能\n\n技能内容',
        },
        {
          '/agents/programmer/skills': ['my-skill'],
          '/agents/programmer/skills/my-skill': ['SKILL.md'],
        },
      );

      const skills = await loader.loadSkills('programmer');
      expect(skills).toHaveLength(1);
      expect(skills[0]?.name).toBe('MySkill');
      expect(skills[0]?.description).toBe('示例技能');
    });

    it('子目录缺少 SKILL.md 时跳过该目录', async () => {
      await setupMockFs(
        {},
        {
          '/agents/programmer/skills': ['empty-skill'],
          '/agents/programmer/skills/empty-skill': [],
        },
      );

      const skills = await loader.loadSkills('programmer');
      expect(skills).toHaveLength(0);
    });
  });

  // ─── loadMemory() ─────────────────────────────────────────────────────────

  describe('loadMemory()', () => {
    it('memory/ 目录不存在时返回空数组', async () => {
      await setupMockFs({}, {});

      const memories = await loader.loadMemory('no-memory-agent');
      expect(memories).toEqual([]);
    });

    it('正确加载按日期命名的 memory 文件', async () => {
      await setupMockFs(
        {
          '/agents/programmer/memory/2026-05-17.md': '今日工作内容',
          '/agents/programmer/memory/2026-05-16.md': '昨日工作内容',
        },
        {
          '/agents/programmer/memory': ['2026-05-17.md', '2026-05-16.md'],
        },
      );

      const memories = await loader.loadMemory('programmer');
      expect(memories).toHaveLength(2);
      // 降序排列（最新在前）
      expect(memories[0]?.date).toBe('2026-05-17');
      expect(memories[1]?.date).toBe('2026-05-16');
    });

    it('daysLimit 限制加载天数', async () => {
      await setupMockFs(
        {
          '/agents/programmer/memory/2026-05-17.md': '今日',
          '/agents/programmer/memory/2026-05-16.md': '昨日',
          '/agents/programmer/memory/2026-05-15.md': '前日',
        },
        {
          '/agents/programmer/memory': [
            '2026-05-17.md',
            '2026-05-16.md',
            '2026-05-15.md',
          ],
        },
      );

      const memories = await loader.loadMemory('programmer', 2);
      expect(memories).toHaveLength(2);
      expect(memories[0]?.date).toBe('2026-05-17');
    });

    it('非日期格式文件被过滤', async () => {
      await setupMockFs(
        {
          '/agents/programmer/memory/2026-05-17.md': '日记',
          '/agents/programmer/memory/notes.md': '笔记（非日期格式）',
        },
        {
          '/agents/programmer/memory': ['2026-05-17.md', 'notes.md'],
        },
      );

      const memories = await loader.loadMemory('programmer');
      expect(memories).toHaveLength(1);
      expect(memories[0]?.date).toBe('2026-05-17');
    });
  });

  // ─── listAgentIds() ────────────────────────────────────────────────────────

  describe('listAgentIds()', () => {
    it('列出所有包含 SOUL.md 的子目录', async () => {
      await setupMockFs(
        {
          '/agents/programmer/SOUL.md': PROGRAMMER_SOUL,
          '/agents/secretary/SOUL.md': SECRETARY_SOUL,
        },
        {
          '/agents': ['programmer', 'secretary', 'broken'],
          '/agents/programmer': ['SOUL.md'],
          '/agents/secretary': ['SOUL.md'],
          '/agents/broken': [],
        },
      );

      const ids = await loader.listAgentIds();
      expect(ids).toContain('programmer');
      expect(ids).toContain('secretary');
      expect(ids).not.toContain('broken');
    });

    it('agents 目录不存在时返回空数组', async () => {
      await setupMockFs({}, {});

      const loader2 = new AgentLoader('/nonexistent');
      const ids = await loader2.listAgentIds();
      expect(ids).toEqual([]);
    });
  });
});
