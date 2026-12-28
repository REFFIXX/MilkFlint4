// The map with what it says in words: the router that is picked, or what to do when there is only one.
import { ExternalLinkIcon } from 'lucide-react';
import { type ReactElement, useCallback, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { GoLink } from '@/components/page-kit';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { usePoll } from '@/hooks/use-poll';
import { href } from '@/lib/router';
import { getMeshMap, type MeshMap, type MeshNode, type MeshStatus } from './api';
import { nodeName, SELF, trafficOf } from './map';
import { MeshMapView } from './mesh-map';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function Details({ node, map }: { node: MeshNode; map: MeshMap }): ReactElement {
  const via = node.via === null ? undefined : map.nodes.find((n) => n.id === node.via);
  const facts: string[] = [
    node.link === 'wire' ? 'On a cable' : node.link === 'mesh' ? 'On the wireless mesh' : 'How it is connected is not known',
    ...(via === undefined ? [] : [`through ${nodeName(via)}`]),
    ...(node.signal === null ? [] : [`${String(node.signal)} dBm`]),
    ...(node.rate === null ? [] : [`link speed ${node.rate.toFixed(0)} Mbit/s`]),
    ...(node.devices === null ? [] : [`${String(node.devices)} on its Wi-Fi`]),
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm">
      <span className="font-medium">{nodeName(node)}</span>
      <span className="text-muted-foreground">{facts.join(' · ')}</span>
      <span className="font-mono text-xs text-muted-foreground">{node.id}</span>
      {node.ip !== null && IPV4.test(node.ip) && (
        <a
          className="ml-auto inline-flex items-center gap-1 link underline-offset-2 hover:underline"
          href={`http://${node.ip}/`}
          target="_blank"
          rel="noreferrer"
        >
          Open its page <ExternalLinkIcon className="size-3.5" />
        </a>
      )}
    </div>
  );
}

export function NetworkCard({ status }: { status: MeshStatus | undefined }): ReactElement {
  const last = useRef<{ map: MeshMap; at: number }>(undefined);
  const { data, error } = usePoll(
    useCallback(async () => {
      const map = await getMeshMap();
      const at = performance.now();
      const before = last.current;
      last.current = { map, at };
      return { map, traffic: trafficOf(before?.map, map, before === undefined ? 0 : (at - before.at) / 1000) };
    }, []),
    5000,
  );
  const [selected, setSelected] = useState<string>();
  const node = selected === SELF ? undefined : data?.map.nodes.find((n) => n.id === selected);

  return (
    <Card>
      <CardHeading
        title="Your network"
        description="Your main router and the access points around it, live. Click one for more."
      />
      <CardContent className="flex flex-col gap-3">
        {status?.installed === false && <Badge variant="warning">mesh11sd missing</Badge>}
        {data === undefined ? (
          error === undefined ? (
            <Skeleton className="h-80 w-full rounded-xl" />
          ) : (
            <p className="text-sm text-muted-foreground">Couldn’t read the map. The page tries again by itself.</p>
          )
        ) : (
          <>
            <MeshMapView map={data.map} traffic={data.traffic} selected={selected} onSelect={setSelected} />
            {node !== undefined && <Details node={node} map={data.map} />}
            {data.map.nodes.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No other routers yet. A wireless one appears here a minute or two after it joins the same Mesh ID and band.
              </p>
            )}
            {!data.map.roaming && (
              <p className="text-sm text-muted-foreground">
                To see access points on a cable too, turn on <GoLink href={href('wifi-roaming')}>Wi-Fi Roaming</GoLink> here and
                on them.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
