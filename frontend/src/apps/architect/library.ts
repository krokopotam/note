/**
 * Katalog elementów NOTE Architect.
 *
 * Jedno miejsce, w którym mieszka cała biblioteka: kategorie, elementy, ich
 * podstawy geometryczne, kolory i zbiory pól właściwości. Element to CZEŚĆ
 * DANYCH — rysuje go `exporters.ts` (string SVG) i `NodeView.tsx` (React) z
 * jednej definicji kształtu, więc dodanie elementu to jeden wiersz tutaj, a nie
 * nowy komponent.
 *
 * Biblioteka jest rozszerzalna: własne elementy projektu living w backendzie
 * (`architect_shapes`) i doklejają się do tej listy jako kategoria „Moje".
 * Nikt nie wstawia tu surowego SVG — własny kształt to podstawa + kolory +
 * ikona, bo do diagramu nie wmasowuje się cudzego skryptu.
 */
import type { ArchitectBaseShape, ArchitectCustomShape } from '../../api/types';

/** Jedna pozycja katalogu. */
export interface LibraryItem {
  /** Identyfikator zapisywany w węźle diagramu (np. `postgres`). */
  id: string;
  label: string;
  /** Kategoria — klucz do `LIBRARY_CATEGORIES`. */
  category: string;
  /** Kształt podstawowy, z którego element jest rysowany. */
  base: ArchitectBaseShape;
  fill: string;
  stroke?: string;
  w: number;
  h: number;
  /** Krótki symbol (emoji / glyph) — ikona elementu. */
  icon?: string;
  /** Zbiór pól inspektora właściwości (propertyFields.ts). */
  fields?: string;
}

export interface LibraryCategory {
  id: string;
  label: string;
  items: LibraryItem[];
}

/** Paleta kategorii — jeden odcień na rodzinę elementów, jak w Visio/Lucidchart. */
const COLORS = {
  basic: { fill: '#e8edf6', stroke: '#5b6b85' },
  app: { fill: '#dcebff', stroke: '#2f6fed' },
  database: { fill: '#d9f2e3', stroke: '#1f7a33' },
  devops: { fill: '#ffe8d1', stroke: '#b25a00' },
  network: { fill: '#d3f1f0', stroke: '#0f766e' },
  people: { fill: '#eadcff', stroke: '#7c3aed' },
  integration: { fill: '#ffdff0', stroke: '#b0337a' },
  uml: { fill: '#e4e7ee', stroke: '#3f4a5f' },
  c4: { fill: '#d6e4f7', stroke: '#1d4ed8' },
  cloud: { fill: '#dbeeff', stroke: '#0369a1' },
  custom: { fill: '#fff3c4', stroke: '#8a5a00' },
};

const item = (
  id: string,
  label: string,
  category: string,
  base: ArchitectBaseShape,
  opts: Partial<LibraryItem> = {},
): LibraryItem => ({
  id,
  label,
  category,
  base,
  fill: COLORS[category as keyof typeof COLORS].fill,
  stroke: COLORS[category as keyof typeof COLORS].stroke,
  w: 140,
  h: 70,
  ...opts,
});

const db = (id: string, label: string, icon: string, extra: Partial<LibraryItem> = {}) =>
  item(id, label, 'database', 'cylinder', { icon, w: 120, h: 90, fields: 'database', ...extra });

/**
 * Domyślny katalog. Podzielony na kategorie jak w specyfikacji: od podstawówek
 * po C4 i chmurę. Każdy element ma rozmiar domyślny dobrany do własnej etykiety.
 */
export const LIBRARY: LibraryItem[] = [
  // --- 1. Podstawowe elementy -------------------------------------------------
  item('rect', 'Prostokąt', 'basic', 'rect'),
  item('roundrect', 'Zaokrąglony prostokąt', 'basic', 'roundrect', { w: 150, h: 70 }),
  item('ellipse', 'Elipsa', 'basic', 'ellipse'),
  item('circle', 'Koło', 'basic', 'ellipse', { w: 90, h: 90 }),
  item('diamond', 'Romb', 'basic', 'diamond', { w: 130, h: 90 }),
  item('trapez', 'Trapez', 'basic', 'trapez'),
  item('hexagon', 'Sześciokąt', 'basic', 'hexagon'),
  item('pentagon', 'Wielokąt', 'basic', 'hexagon', { w: 110, h: 95 }),
  item('container', 'Kontener', 'basic', 'container', { w: 320, h: 220, fields: 'container' }),
  item('line', 'Linia', 'basic', 'line', { w: 160, h: 8 }),
  item('note', 'Notatka', 'basic', 'note', { w: 150, h: 100, fill: '#fff9c4' }),
  item('label', 'Etykieta', 'basic', 'label', { w: 110, h: 36, fill: 'transparent' }),
  item('text', 'Obszar tekstowy', 'basic', 'text', { w: 180, h: 90, fill: 'transparent' }),
  item('image', 'Obraz', 'basic', 'image', { w: 140, h: 100 }),
  item('icon', 'Ikona', 'basic', 'roundrect', { w: 64, h: 64, icon: '★' }),

  // --- 2. Architektura aplikacji ----------------------------------------------
  item('webapp', 'Aplikacja webowa', 'app', 'roundrect', { icon: '🌐', fields: 'service' }),
  item('mobileapp', 'Aplikacja mobilna', 'app', 'roundrect', { icon: '📱', fields: 'service' }),
  item('frontend', 'Frontend', 'app', 'rect', { icon: '🖥', fields: 'service' }),
  item('backend', 'Backend', 'app', 'rect', { icon: '⚙️', fields: 'service' }),
  item('module', 'Moduł aplikacyjny', 'app', 'roundrect', { icon: '🧩', fields: 'service' }),
  item('microservice', 'Mikroserwis', 'app', 'roundrect', { icon: '🔹', fields: 'microservice' }),
  item('monolith', 'Monolit', 'app', 'rect', { icon: '🗿', fields: 'service' }),
  item('api', 'API', 'app', 'hexagon', { icon: '🔌', w: 120, h: 80, fields: 'api' }),
  item('restapi', 'REST API', 'app', 'hexagon', { icon: '🔌', w: 120, h: 80, fields: 'api' }),
  item('graphql', 'GraphQL API', 'app', 'hexagon', { icon: '◧', w: 130, h: 80, fields: 'api' }),
  item('apigateway', 'API Gateway', 'app', 'hexagon', { icon: '🚪', w: 140, h: 84, fields: 'service' }),
  item('reverseproxy', 'Reverse Proxy', 'app', 'hexagon', { icon: '🔄', w: 140, h: 80, fields: 'service' }),
  item('loadbalancer', 'Load Balancer', 'app', 'hexagon', { icon: '⚖️', w: 140, h: 80, fields: 'service' }),
  item('authservice', 'Authentication Service', 'app', 'roundrect', { icon: '🔐', fields: 'service' }),
  item('authzservice', 'Authorization Service', 'app', 'roundrect', { icon: '🛡', fields: 'service' }),
  item('worker', 'Worker', 'app', 'roundrect', { icon: '🔧', fields: 'service' }),
  item('scheduler', 'Scheduler', 'app', 'roundrect', { icon: '⏰', fields: 'service' }),
  item('job', 'Background Job', 'app', 'roundrect', { icon: '⌛', fields: 'service' }),
  item('broker', 'Message Broker', 'app', 'roundrect', { icon: '📨', fields: 'service' }),
  item('eventbus', 'Event Bus', 'app', 'roundrect', { icon: '🚌', fields: 'service' }),
  item('websocket', 'WebSocket', 'app', 'roundrect', { icon: '🔌', fields: 'service' }),
  item('cdn', 'CDN', 'app', 'cloud', { icon: '🌍', fields: 'service' }),
  item('cache', 'Cache', 'app', 'roundrect', { icon: '⚡', fields: 'database' }),
  item('redis', 'Redis', 'database', 'cylinder', { icon: '⚡', fields: 'database' }),
  item('registry', 'Service Registry', 'app', 'roundrect', { icon: '📒', fields: 'service' }),

  // --- 3. Bazy danych i przechowywanie ------------------------------------------
  db('reldb', 'Relacyjna baza danych', '🗄'),
  db('postgres', 'PostgreSQL', '🐘'),
  db('mysql', 'MySQL', '🐬'),
  db('mariadb', 'MariaDB', '🦭'),
  db('sqlite', 'SQLite', '📄', { w: 110, h: 80 }),
  db('mongo', 'MongoDB', '🍃'),
  db('cassandra', 'Cassandra', '🗃'),
  db('elastic', 'Elasticsearch / OpenSearch', '🔍', { w: 170 }),
  db('redisdb', 'Redis Database', '⚡'),
  db('warehouse', 'Data Warehouse', '🏬', { w: 150 }),
  db('lake', 'Data Lake', '🌊', { w: 140 }),
  item('storage', 'Storage', 'database', 'cylinder', { icon: '📦', fields: 'database' }),
  item('objstorage', 'Object Storage', 'database', 'cloud', { icon: '🪣', fields: 'database' }),
  item('filestorage', 'File Storage', 'database', 'cylinder', { icon: '🗂', fields: 'database' }),
  item('backup', 'Backup', 'database', 'cylinder', { icon: '💾', fields: 'database' }),
  item('replication', 'Replication', 'database', 'roundrect', { icon: '👥', w: 120, h: 60 }),
  item('dbcluster', 'Database Cluster', 'database', 'cylinder', { icon: '🧊', w: 150, fields: 'database' }),

  // --- 4. Infrastruktura i DevOps ------------------------------------------------
  item('physserver', 'Serwer fizyczny', 'devops', 'rect', { icon: '🖥', fields: 'server' }),
  item('vm', 'Serwer wirtualny', 'devops', 'rect', { icon: '👻', fields: 'server' }),
  item('machine', 'Maszyna wirtualna', 'devops', 'rect', { icon: '💻', fields: 'server' }),
  item('docker', 'Kontener Docker', 'devops', 'roundrect', { icon: '🐳', fields: 'service' }),
  item('k8s', 'Kubernetes', 'devops', 'hexagon', { icon: '☸️', w: 130, h: 90, fields: 'service' }),
  item('pod', 'Pod', 'devops', 'roundrect', { icon: '🛶', w: 110, h: 64, fields: 'service' }),
  item('node', 'Node', 'devops', 'rect', { icon: '🟩', fields: 'server' }),
  item('cluster', 'Cluster', 'devops', 'container', { icon: '🧊', w: 300, h: 200, fields: 'container' }),
  item('registry-docker', 'Docker Registry', 'devops', 'roundrect', { icon: '📮', fields: 'service' }),
  item('cicd', 'CI/CD Pipeline', 'devops', 'roundrect', { icon: '🔁', w: 170, fields: 'service' }),
  item('git', 'Git Repository', 'devops', 'roundrect', { icon: '🌿', fields: 'service' }),
  item('build', 'Build Server', 'devops', 'rect', { icon: '🏗', fields: 'server' }),
  item('monitoring', 'Monitoring', 'devops', 'roundrect', { icon: '📈', fields: 'service' }),
  item('logging', 'Logging', 'devops', 'roundrect', { icon: '📜', fields: 'service' }),
  item('alerting', 'Alerting', 'devops', 'roundrect', { icon: '🚨', fields: 'service' }),
  item('firewall', 'Firewall', 'devops', 'roundrect', { icon: '🧱', fields: 'network' }),
  item('router', 'Router', 'devops', 'roundrect', { icon: '🔀', fields: 'network' }),
  item('switch', 'Switch', 'devops', 'roundrect', { icon: '🎚', fields: 'network' }),
  item('dns', 'DNS', 'devops', 'roundrect', { icon: '📇', fields: 'network' }),
  item('vpn', 'VPN', 'devops', 'roundrect', { icon: '🕳', fields: 'network' }),
  item('proxy', 'Proxy', 'devops', 'roundrect', { icon: '🎭', fields: 'network' }),
  item('cloudservice', 'Cloud Service', 'devops', 'cloud', { icon: '☁️', fields: 'service' }),

  // --- 5. Architektura sieciowa ----------------------------------------------------
  item('internet', 'Internet', 'network', 'cloud', { icon: '🌐', w: 150, h: 90, fields: 'network' }),
  item('lan', 'Sieć LAN', 'network', 'container', { icon: '🏠', w: 300, h: 200, fields: 'container' }),
  item('wan', 'Sieć WAN', 'network', 'container', { icon: '🌍', w: 320, h: 200, fields: 'container' }),
  item('vlan', 'VLAN', 'network', 'roundrect', { icon: '🏷', fields: 'network' }),
  item('subnet', 'Subnet', 'network', 'roundrect', { icon: '🔢', fields: 'network' }),
  item('vpc', 'VPC', 'network', 'container', { icon: '🔒', w: 320, h: 220, fields: 'container' }),
  item('pubnet', 'Public Network', 'network', 'cloud', { icon: '🌤', fields: 'network' }),
  item('prvnet', 'Private Network', 'network', 'cloud', { icon: '🌥', fields: 'network' }),
  item('dmz', 'DMZ', 'network', 'container', { icon: '⛔', w: 280, h: 180, fields: 'container' }),
  item('firewall2', 'Firewall', 'network', 'roundrect', { icon: '🧱', fields: 'network' }),
  item('router2', 'Router', 'network', 'roundrect', { icon: '🔀', fields: 'network' }),
  item('gateway', 'Gateway', 'network', 'hexagon', { icon: '🚪', fields: 'network' }),
  item('dnsserver', 'DNS Server', 'network', 'roundrect', { icon: '📇', fields: 'network' }),
  item('endpoint', 'Endpoint', 'network', 'roundrect', { icon: '🔚', fields: 'network' }),
  item('client', 'Client', 'network', 'roundrect', { icon: '💻', fields: 'person' }),
  item('externalsys', 'System zewnętrzny', 'network', 'rect', { icon: '🌐', fields: 'service' }),

  // --- 6. Użytkownicy i systemy zewnętrzne ------------------------------------------
  item('user', 'Użytkownik', 'people', 'actor', { icon: '👤', w: 80, h: 100, fields: 'person' }),
  item('admin', 'Administrator', 'people', 'actor', { icon: '🧑‍💼', w: 80, h: 100, fields: 'person' }),
  item('customer', 'Klient', 'people', 'actor', { icon: '🛒', w: 80, h: 100, fields: 'person' }),
  item('operator', 'Operator', 'people', 'actor', { icon: '🎛', w: 80, h: 100, fields: 'person' }),
  item('external', 'System zewnętrzny', 'people', 'rect', { icon: '🏢', fields: 'service' }),
  item('partner', 'Partner', 'people', 'rect', { icon: '🤝', fields: 'service' }),
  item('extapi', 'Zewnętrzne API', 'people', 'hexagon', { icon: '🔗', fields: 'api' }),
  item('provider', 'Dostawca usług', 'people', 'rect', { icon: '🚚', fields: 'service' }),
  item('payments', 'System płatności', 'people', 'rect', { icon: '💳', fields: 'service' }),
  item('authsys', 'System autoryzacji', 'people', 'rect', { icon: '🔑', fields: 'service' }),

  // --- 7. Integracja i komunikacja ---------------------------------------------------
  item('rest', 'REST', 'integration', 'roundrect', { icon: '🌐', w: 100, h: 50 }),
  item('grpc', 'gRPC', 'integration', 'roundrect', { icon: '⚡', w: 100, h: 50 }),
  item('soap', 'SOAP', 'integration', 'roundrect', { icon: '📨', w: 100, h: 50 }),
  item('http', 'HTTP / HTTPS', 'integration', 'roundrect', { icon: '🔒', w: 120, h: 50 }),
  item('tcp', 'TCP', 'integration', 'roundrect', { icon: '🔌', w: 90, h: 50 }),
  item('udp', 'UDP', 'integration', 'roundrect', { icon: '📡', w: 90, h: 50 }),
  item('ws', 'WebSocket', 'integration', 'roundrect', { icon: '🔁', w: 120, h: 50 }),
  item('amqp', 'AMQP', 'integration', 'roundrect', { icon: '🐰', w: 100, h: 50 }),
  item('mqtt', 'MQTT', 'integration', 'roundrect', { icon: '📶', w: 100, h: 50 }),
  item('kafka', 'Kafka', 'integration', 'roundrect', { icon: '🌀', w: 110, h: 56, fields: 'service' }),
  item('rabbit', 'RabbitMQ', 'integration', 'roundrect', { icon: '🐇', w: 120, h: 56, fields: 'service' }),
  item('streaming', 'Event Streaming', 'integration', 'roundrect', { icon: '🌊', w: 150, h: 56 }),
  item('filetransfer', 'File Transfer', 'integration', 'roundrect', { icon: '📁', w: 130, h: 50 }),
  item('sftp', 'SFTP', 'integration', 'roundrect', { icon: '🔐', w: 100, h: 50 }),
  item('dbconn', 'Database Connection', 'integration', 'roundrect', { icon: '🔗', w: 170, h: 50 }),

  // --- 8. UML ----------------------------------------------------------------------------
  item('uml-class', 'Class', 'uml', 'rect', { icon: '📦', fields: 'uml' }),
  item('uml-interface', 'Interface', 'uml', 'roundrect', { icon: '🔌', fields: 'uml' }),
  item('uml-abstract', 'Abstract Class', 'uml', 'rect', { icon: '📐', fields: 'uml' }),
  item('uml-object', 'Object', 'uml', 'roundrect', { icon: '⬜', fields: 'uml' }),
  item('uml-package', 'Package', 'uml', 'package', { icon: '🗂', fields: 'container' }),
  item('uml-component', 'Component', 'uml', 'component', { icon: '🧩', fields: 'uml' }),
  item('uml-node', 'Deployment Node', 'uml', 'rect', { icon: '🖥', fields: 'server' }),
  item('uml-actor', 'Actor', 'uml', 'actor', { icon: '👤', w: 80, h: 100, fields: 'person' }),
  item('uml-usecase', 'Use Case', 'uml', 'ellipse', { icon: '⚪', fields: 'uml' }),
  item('uml-activity', 'Activity', 'uml', 'roundrect', { icon: '▶️', fields: 'uml' }),
  item('uml-state', 'State', 'uml', 'roundrect', { icon: '⏺', fields: 'uml' }),
  item('uml-sequence', 'Sequence', 'uml', 'rect', { icon: '↕️', fields: 'uml' }),
  item('uml-note', 'Note', 'uml', 'note', { icon: '🗒', fill: '#fff9c4' }),

  // --- 9. C4 Model ----------------------------------------------------------------------------
  item('c4-person', 'Person', 'c4', 'actor', { icon: '👤', w: 90, h: 110, fields: 'person' }),
  item('c4-system', 'Software System', 'c4', 'rect', { icon: '🖥', fields: 'service' }),
  item('c4-boundary', 'Software System Boundary', 'c4', 'container', { icon: '⬜', w: 360, h: 240, fields: 'container' }),
  item('c4-container', 'Container', 'c4', 'rect', { icon: '🗃', fields: 'service' }),
  item('c4-component', 'Component', 'c4', 'component', { icon: '🧩', fields: 'uml' }),
  item('c4-code', 'Code Element', 'c4', 'roundrect', { icon: '📄', fields: 'uml' }),
  item('c4-node', 'Deployment Node', 'c4', 'rect', { icon: '🖥', fields: 'server' }),
  item('c4-relationship', 'Relationship', 'c4', 'label', { icon: '➡️', w: 120, h: 40, fill: 'transparent' }),

  // --- 10. Chmura ------------------------------------------------------------------------------
  item('aws', 'AWS', 'cloud', 'cloud', { icon: '🟠', fields: 'service' }),
  item('azure', 'Microsoft Azure', 'cloud', 'cloud', { icon: '🔷', fields: 'service' }),
  item('gcp', 'Google Cloud', 'cloud', 'cloud', { icon: '🌝', fields: 'service' }),
  item('cloudstorage', 'Cloud Storage', 'cloud', 'cloud', { icon: '🪣', fields: 'database' }),
  item('clouddb', 'Cloud Database', 'cloud', 'cylinder', { icon: '🗄', fields: 'database' }),
  item('cloudfunction', 'Cloud Function', 'cloud', 'hexagon', { icon: 'ƒ', fields: 'service' }),
  item('serverless', 'Serverless', 'cloud', 'cloud', { icon: '☁️', fields: 'service' }),
  item('k8sservice', 'Kubernetes Service', 'cloud', 'hexagon', { icon: '☸️', fields: 'service' }),
  item('vnet', 'Virtual Network', 'cloud', 'container', { icon: '🕸', w: 300, h: 200, fields: 'container' }),
  item('apim', 'API Management', 'cloud', 'hexagon', { icon: '🎛', fields: 'api' }),
];

/** Nazwy kategorii — kolejność ma znaczenie (tak renderuje się panel). */
export const CATEGORY_ORDER = [
  'basic',
  'app',
  'database',
  'devops',
  'network',
  'people',
  'integration',
  'uml',
  'c4',
  'cloud',
  'custom',
];

export const CATEGORY_LABELS: Record<string, string> = {
  basic: 'Podstawowe elementy',
  app: 'Architektura aplikacji',
  database: 'Bazy danych i przechowywanie',
  devops: 'Infrastruktura i DevOps',
  network: 'Architektura sieciowa',
  people: 'Użytkownicy i systemy zewnętrzne',
  integration: 'Integracja i komunikacja',
  uml: 'UML',
  c4: 'C4 Model',
  cloud: 'Chmura',
  custom: 'Moje elementy',
};

/** Katalog posortowany po kategoriach — tak podawać do panelu. */
export function libraryByCategory(extra: ArchitectCustomShape[] = []): LibraryCategory[] {
  const groups = new Map<string, LibraryItem[]>();
  for (const entry of LIBRARY) {
    const list = groups.get(entry.category) ?? [];
    list.push(entry);
    groups.set(entry.category, list);
  }
  for (const shape of extra) {
    const list = groups.get('custom') ?? [];
    list.push({
      id: shape.id,
      label: shape.name,
      category: 'custom',
      base: shape.base,
      fill: shape.fill || COLORS.custom.fill,
      stroke: shape.stroke || COLORS.custom.stroke,
      w: shape.w,
      h: shape.h,
      icon: shape.icon,
    });
    groups.set('custom', list);
  }
  return CATEGORY_ORDER.filter((category) => groups.has(category)).map((category) => ({
    id: category,
    label: CATEGORY_LABELS[category] ?? category,
    items: groups.get(category) ?? [],
  }));
}

/** Element po id (z biblioteki lub własnych) — albo null. */
export function findItem(id: string, extra: ArchitectCustomShape[] = []): LibraryItem | null {
  const known = LIBRARY.find((entry) => entry.id === id);
  if (known) return known;
  const custom = extra.find((shape) => shape.id === id);
  return custom
    ? {
        id: custom.id,
        label: custom.name,
        category: 'custom',
        base: custom.base,
        fill: custom.fill || COLORS.custom.fill,
        stroke: custom.stroke || COLORS.custom.stroke,
        w: custom.w,
        h: custom.h,
        icon: custom.icon,
      }
    : null;
}

/** Wyszukiwarka katalogu: po nazwie i po id, bez rozróżniania wielkości liter. */
export function searchLibrary(query: string, extra: ArchitectCustomShape[] = []): LibraryCategory[] {
  const needle = query.trim().toLowerCase();
  const categories = libraryByCategory(extra);
  if (needle === '') return categories;
  return categories
    .map((category) => ({
      ...category,
      items: category.items.filter(
        (entry) =>
          entry.label.toLowerCase().includes(needle) || entry.id.toLowerCase().includes(needle),
      ),
    }))
    .filter((category) => category.items.length > 0);
}