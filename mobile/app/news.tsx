import { type Href, useRouter } from 'expo-router';
import React from 'react';

import { Face } from '@/components/Picture';
import { Empty, Heading, Holder, RoundButton, Rows, Screen } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import type { Art } from '@/lib/art';
import { color, tint } from '@/lib/theme';
import type { News, NewsItem } from '@/lib/types';
import { ago, clock, dayName } from '@/lib/when';
import { capital } from '@/lib/words';

/** The page each piece of news opens. */
export function pageFor(n: NewsItem): Href {
  switch (n.kind) {
    case 'alarm': return { pathname: '/urgent/[id]', params: { id: n.ref } };
    case 'request': return { pathname: '/request/[id]', params: { id: n.ref } };
    case 'goal': case 'milestone': return { pathname: '/goal/[id]', params: { id: n.ref } };
    case 'clash': { const [a, b] = n.ref.split(','); return { pathname: '/clash', params: { a, b } }; }
    case 'ride': return { pathname: '/ride/[id]', params: { id: n.ref } };
    case 'message': return { pathname: '/send', params: { to: n.person_id ?? '' } };
    case 'call': return { pathname: '/call/[id]', params: { id: n.ref } };
    case 'photo': return { pathname: '/message/[id]', params: { id: n.ref } };
    case 'event': return { pathname: '/event/[id]', params: { id: n.ref } };
    case 'split': return { pathname: '/split/[id]', params: { id: n.ref } };
    case 'repeat': return { pathname: '/shop/monthly', params: { person: n.ref } };
    case 'problem': return { pathname: '/order/wrong/[id]', params: { id: n.ref } };
    case 'limit': return '/shop/spending';
    case 'nudge': return { pathname: '/goal/[id]', params: { id: n.ref } };
    case 'medicine': return { pathname: '/health/medicines', params: { person: n.ref } };
    case 'day': return '/days';
    case 'week': return '/week';
    case 'chat': return '/chat';
    case 'familycall': return '/family-call';
    case 'planned': return { pathname: '/calling/[id]', params: { id: n.ref } };
  }
}
const pictures: Partial<Record<NewsItem['kind'], Art>> = { ride: 'car', clash: 'calendar', event: 'calendar', photo: 'rangoli', split: 'wallet', limit: 'wallet', repeat: 'groceries', problem: 'groceries', nudge: 'goals', day: 'cake' };

export default function NewsScreen() {
  const router = useRouter();
  const news = useData<News>('/news', 15000);
  const { find } = useFamily();
  const row = (n: NewsItem) => {
    const who = find(n.person_id);
    const art = pictures[n.kind];
    return {
      key: n.kind + n.ref, title: n.title, onPress: () => router.push(pageFor(n)),
      detail: n.kind === 'planned' ? `${dayName(n.at)}, ${clock(n.at)}` : [capital(n.detail).replace(/[.।]+$/, ''), ['message', 'photo'].includes(n.kind) ? ago(n.at) : ''].filter(Boolean).join('. '),
      left: n.kind === 'alarm' ? <Holder icon="phone" fill={color.coralDeep} tone={color.white} /> : n.kind === 'request' ? <Holder icon="lock" fill={tint.lavender} />
        : art ? <Holder art={art} fill={n.kind === 'clash' ? tint.pink : tint.yellow} /> : who ? <Face name={who.name} picture={who.picture} color={who.color} size={48} /> : <Holder icon="bell" fill={tint.yellow} />,
    };
  };
  const { asks = [], know = [] } = news.data ?? {};
  return (
    <Screen title="What’s new" detail="Only what needs you comes first" right={<RoundButton icon="gear" label="What Pal tells you" onPress={() => router.push('/notify')} />} {...news} onRefresh={news.refresh}>
      {!asks.length && !know.length && <Empty title="Nothing new" detail="When someone needs a yes from you, or sends you something, it shows here." />}
      {asks.length > 0 && <><Heading>Needs a yes or no</Heading><Rows items={asks.map(row)} /></>}
      {know.length > 0 && <><Heading>Good to know</Heading><Rows items={know.map(row)} /></>}
    </Screen>
  );
}
