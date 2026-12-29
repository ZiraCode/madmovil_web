// Política de crawlers de public/robots.txt: un grupo propio gana al de "*" (RFC 9309), así
// que un bot sin grupo entra y uno con "Disallow: /" no. Aquí se fija quién queda fuera y,
// sobre todo, que ningún cambio deje fuera a los buscadores por descuido.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function parseGroups(text: string): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  let agents: string[] = [];
  let inRules = false;
  for (const raw of text.split(/\r?\n/)) {
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(raw.replace(/#.*/, '').trim());
    if (!match) continue;
    const field = match[1].toLowerCase();
    if (field === 'user-agent') {
      if (inRules) agents = [];
      inRules = false;
      const agent = match[2].toLowerCase();
      agents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
    } else if (field === 'allow' || field === 'disallow') {
      inRules = true;
      for (const agent of agents) groups.get(agent)?.push(`${field} ${match[2]}`);
    }
  }
  return groups;
}

const text = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const groups = parseGroups(text);
const rulesFor = (bot: string) => groups.get(bot.toLowerCase()) ?? groups.get('*');

describe('robots.txt', () => {
  it.each(['ExaSearchBot', 'SemrushBot', 'GPTBot', 'ClaudeBot', 'CCBot'])('%s queda fuera de toda la web', (bot) => {
    expect(rulesFor(bot)).toEqual(['disallow /']);
  });

  it.each(['Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot'])('%s puede rastrearla', (bot) => {
    expect(rulesFor(bot)).toEqual(['allow /']);
  });

  it('sigue anunciando los sitemaps', () => {
    expect(text.match(/^Sitemap: https:\/\/www\.madmovil\.es\//gm)).toHaveLength(4);
  });
});
