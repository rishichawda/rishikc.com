import type { APIContext } from 'astro';
import { getCollection } from 'astro:content';
import { KNOWS_ABOUT, topicName } from '../utils/topics';
import { llms, profile } from '../utils/siteData';
import { CONTENT_LICENSE } from '../utils/topics';
import type { Section } from '../utils/siteData';

export async function GET(context: APIContext) {
  const site = context.site!.toString().replace(/\/$/, '');
  // The projects collection has one entry per top-level key of projects.json; look the lists up by id.
  const projectEntries = await getCollection('projects');
  const listOf = (id: string) => {
    const entry = projectEntries.find((e) => e.id === id);
    if (!Array.isArray(entry?.data)) throw new Error(`projects.json has no list named ${id}`);
    return entry.data as unknown[];
  };
  const projects = listOf('data');
  const projectPages = (await getCollection('projectPages')).sort((a, b) => a.id.localeCompare(b.id));
  const stats = projectEntries.find((e) => e.id === 'open_source_contributions_stats')?.data as { total_pull_requests?: number } | undefined;
  const pullRequests = stats?.total_pull_requests;
  if (typeof pullRequests !== 'number') throw new Error('projects.json has no open_source_contributions_stats.total_pull_requests');

  // The text in content/about/llms.json uses these placeholders.
  const fill = (text: string) =>
    text
      .replaceAll('{name}', profile.name)
      .replaceAll('{site}', site)
      .replaceAll('{license}', `${CONTENT_LICENSE.name} (${CONTENT_LICENSE.url})`)
      .replaceAll('{exclusions}', CONTENT_LICENSE.exclusions)
      .replaceAll('{code}', `${CONTENT_LICENSE.code.name} (${site}${CONTENT_LICENSE.termsPath}#code)`)
      .replaceAll('{projects}', String(projects.length))
      .replaceAll('{pullRequests}', pullRequests.toLocaleString('en-US'));
  const link = ({ title, path, description }: Section) =>
    `- [${title}](${site}${path})${description ? `: ${fill(description)}` : ''}`;

  // The key topics are the same list the Person markup gives as knowsAbout.
  const topics = [...KNOWS_ABOUT.map(topicName), ...llms.extraTopics].join(', ');
  const contact = [
    link(llms.contact),
    ...llms.contact.socials.flatMap((platform) => {
      const social = profile.socials.find((s) => s.platform === platform);
      return social ? [`- [${platform}](${social.url})`] : [];
    }),
  ].join('\n');

  const body = `# ${profile.name}

> ${fill(llms.summary)}

## About

${profile.summary} Based in ${profile.location}.

## Content Sections

${llms.sections.map(link).join('\n')}

## Projects

${projectPages.map((page) => link({ title: page.data.metaTitle, path: `/projects/${page.id}/`, description: page.data.description })).join('\n')}

## Key Topics

${topics}

## Attribution

${fill(llms.attribution)}

## Contact

${contact}

## Optional

${llms.optional.map(link).join('\n')}
- Website: ${site}
`;

  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
