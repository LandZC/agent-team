/**
 * AgentRegistry 单元测试
 *
 * 覆盖：
 * - scanAndRegister：正常注册、部分 Agent 加载失败的容错
 * - getAgent：存在/不存在
 * - findByRole：精确匹配
 * - findByCapability：模糊关键词匹配
 * - listAll / size
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AgentRegistry } from '../agent/agent-registry.js';
import type { AgentDefinition } from '../types/agent.js';

// ── 打桩 AgentLoader ─────────────────────────────────────────────────────────

vi.mock('../agent/agent-loader.js', () => {
  const mockLoader = {
    listAgentIds: vi.fn(),
    load: vi.fn(),
  };
  return {
    AgentLoader: vi.fn(() => mockLoader),
    __mockLoader: mockLoader,
  };
});

async function getMockLoader() {
  const mod = await import('../agent/agent-loader.js') as any;
  return mod.__mockLoader as {
    listAgentIds: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
  };
}

// ── 测试数据 ─────────────────────────────────────────────────────────────────

function makeDefinition(overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id: 'programmer',
    role: 'programmer',
    name: '程序员',
    soul: '# SOUL.md — 程序员\n工匠，专注 coding。',
    identity: '# IDENTITY.md — 程序员\n一线开发者。',
    skills: [],
    memoryDir: '/agents/programmer/memory',
    status: 'active',
    ...overrides,
  };
}

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('AgentRegistry', () => {
  let registry: AgentRegistry;

  beforeEach(async () => {
    registry = new AgentRegistry('/agents');
    const mock = await getMockLoader();
    mock.listAgentIds.mockReset();
    mock.load.mockReset();
  });

  // ─── scanAndRegister ──────────────────────────────────────────────────────

  describe('scanAndRegister()', () => {
    it('空目录时注册表为空', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue([]);

      await registry.scanAndRegister();

      expect(registry.size).toBe(0);
      expect(registry.listAll()).toHaveLength(0);
    });

    it('成功注册所有有效 Agent', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer', 'secretary']);
      mock.load.mockImplementation(async (id: string) => {
        if (id === 'programmer') return makeDefinition({ id: 'programmer', role: 'programmer' });
        return makeDefinition({ id: 'secretary', role: 'secretary', name: '秘书' });
      });

      await registry.scanAndRegister();

      expect(registry.size).toBe(2);
      expect(registry.getAgent('programmer')).toBeDefined();
      expect(registry.getAgent('secretary')).toBeDefined();
    });

    it('单个 Agent 加载失败时其他 Agent 仍然注册成功', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['good', 'broken']);
      mock.load.mockImplementation(async (id: string) => {
        if (id === 'broken') throw new Error('Config parse error');
        return makeDefinition({ id: 'good', role: 'programmer' });
      });

      await registry.scanAndRegister();

      expect(registry.size).toBe(1);
      expect(registry.getAgent('good')).toBeDefined();
      expect(registry.getAgent('broken')).toBeUndefined();
    });

    it('多次调用 scanAndRegister 幂等（新结果覆盖旧结果）', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer']);
      mock.load.mockResolvedValue(makeDefinition());

      await registry.scanAndRegister();
      await registry.scanAndRegister();

      // 只有一个（Map.set 覆盖相同 key）
      expect(registry.size).toBe(1);
    });
  });

  // ─── getAgent ────────────────────────────────────────────────────────────

  describe('getAgent()', () => {
    beforeEach(async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer']);
      mock.load.mockResolvedValue(makeDefinition());
      await registry.scanAndRegister();
    });

    it('存在的 Agent 返回 entry', () => {
      const entry = registry.getAgent('programmer');
      expect(entry).toBeDefined();
      expect(entry?.id).toBe('programmer');
      expect(entry?.role).toBe('programmer');
    });

    it('不存在的 Agent 返回 undefined', () => {
      expect(registry.getAgent('nonexistent')).toBeUndefined();
    });
  });

  // ─── findByRole ───────────────────────────────────────────────────────────

  describe('findByRole()', () => {
    beforeEach(async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer', 'secretary', 'auditor']);
      mock.load.mockImplementation(async (id: string) => {
        const roles: Record<string, any> = {
          programmer: 'programmer',
          secretary: 'secretary',
          auditor: 'auditor',
        };
        return makeDefinition({ id, role: roles[id], name: id });
      });
      await registry.scanAndRegister();
    });

    it('按角色返回匹配的 Agent', () => {
      const programmers = registry.findByRole('programmer');
      expect(programmers).toHaveLength(1);
      expect(programmers[0]?.id).toBe('programmer');
    });

    it('角色不存在时返回空数组', () => {
      const workers = registry.findByRole('worker');
      expect(workers).toHaveLength(0);
    });

    it('多个同角色 Agent 均被返回', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['prog1', 'prog2']);
      mock.load.mockImplementation(async (id: string) =>
        makeDefinition({ id, role: 'programmer', name: id }),
      );
      const reg2 = new AgentRegistry('/agents');
      await reg2.scanAndRegister();

      const list = reg2.findByRole('programmer');
      expect(list).toHaveLength(2);
    });
  });

  // ─── findByCapability ─────────────────────────────────────────────────────

  describe('findByCapability()', () => {
    beforeEach(async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer']);
      mock.load.mockResolvedValue(
        makeDefinition({
          soul: '# SOUL.md — 程序员\ncoding 和 testing',
          identity: '# IDENTITY.md — 程序员\n实现',
        }),
      );
      await registry.scanAndRegister();
    });

    it('关键词完全匹配', () => {
      // programmer 角色固有能力包含 'coding'
      const result = registry.findByCapability('coding');
      expect(result.length).toBeGreaterThan(0);
    });

    it('关键词大小写不敏感', () => {
      const result = registry.findByCapability('CODING');
      expect(result.length).toBeGreaterThan(0);
    });

    it('不匹配的关键词返回空数组', () => {
      const result = registry.findByCapability('blockchain_magic_xyz');
      expect(result).toHaveLength(0);
    });

    it('内容包含测试关键词时匹配 testing', () => {
      // soul 中含 'testing'
      const result = registry.findByCapability('testing');
      expect(result.length).toBeGreaterThan(0);
    });
  });

  // ─── listAll / size ───────────────────────────────────────────────────────

  describe('listAll() / size', () => {
    it('初始注册表为空', () => {
      expect(registry.listAll()).toHaveLength(0);
      expect(registry.size).toBe(0);
    });

    it('注册后正确返回所有 entry', async () => {
      const mock = await getMockLoader();
      mock.listAgentIds.mockResolvedValue(['programmer', 'secretary']);
      mock.load.mockImplementation(async (id: string) =>
        makeDefinition({ id, role: id === 'secretary' ? 'secretary' : 'programmer', name: id }),
      );
      await registry.scanAndRegister();

      const all = registry.listAll();
      expect(all).toHaveLength(2);
      const ids = all.map((e) => e.id);
      expect(ids).toContain('programmer');
      expect(ids).toContain('secretary');
    });
  });
});
