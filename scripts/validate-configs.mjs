import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const agentsDir = join(process.cwd(), 'agents');
const agents = ['architect', 'auditor', 'hr', 'programmer', 'secretary'];

let allOk = true;

for (const agentId of agents) {
  const configPath = join(agentsDir, agentId, 'config.yaml');
  try {
    const content = readFileSync(configPath, 'utf-8');
    const config = parse(content);

    // Basic validation
    const checks = [];
    if (config.id !== agentId) checks.push(`id mismatch: ${config.id} != ${agentId}`);
    if (!config.name) checks.push('missing name');
    if (!config.role) checks.push('missing role');
    if (!config.model?.provider) checks.push('missing model.provider');
    if (!config.model?.name) checks.push('missing model.name');
    if (config.model?.temperature < 0 || config.model?.temperature > 1) checks.push('temperature out of range');
    if (!config.maxTurns || config.maxTurns <= 0) checks.push('invalid maxTurns');
    if (!config.thinkingLevel) checks.push('missing thinkingLevel');
    if (!config.permissions) checks.push('missing permissions');
    if (!config.systemPrompt) checks.push('missing systemPrompt');
    if (!config.tools) checks.push('missing tools');

    if (checks.length > 0) {
      console.error(`❌ ${agentId}: ${checks.join(', ')}`);
      allOk = false;
    } else {
      console.log(`✅ ${agentId}: OK (role=${config.role}, model=${config.model.name}, temp=${config.model.temperature}, thinking=${config.thinkingLevel}, maxTurns=${config.maxTurns})`);
    }
  } catch (e) {
    console.error(`❌ ${agentId}: ${e.message}`);
    allOk = false;
  }
}

process.exit(allOk ? 0 : 1);
