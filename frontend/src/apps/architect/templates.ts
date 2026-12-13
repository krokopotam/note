/**
 * Szablony diagramów: gotowe układy, od których można zacząć, a potem
 * wszystko dowolnie zmienić. Każdy szablon to CZYSTE DANE + jedna funkcja,
 * która składa je na diagram — dzięki temu testy mogą sprawdzić, że każdy
 * szablon buduje poprawne dane (węzły istnieją, konektory nie wiszą w powietrzu).
 */
import type { ArchitectDiagramData } from '../../api/types';
import { findItem } from './library';
import { addEdge, addNode, emptyDiagram } from './model';

export interface TemplateNode {
  shape: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
}

export interface TemplateEdge {
  from: number;
  to: number;
  label?: string;
  style?: 'orthogonal' | 'straight' | 'curve' | 'polyline';
  dashed?: boolean;
}

export interface Template {
  id: string;
  label: string;
  description: string;
  build: () => ArchitectDiagramData;
}

/** Składa szablon: węzły po kolei, potem konektory po indeksach. */
function makeDiagram(nodes: TemplateNode[], edges: TemplateEdge[]): ArchitectDiagramData {
  let data = emptyDiagram();
  const ids: string[] = [];
  for (const spec of nodes) {
    const item = findItem(spec.shape);
    if (!item) throw new Error(`szablon używa nieznanego elementu: ${spec.shape}`);
    const result = addNode(
      data,
      {
        id: item.id,
        base: item.base,
        category: item.category,
        w: spec.w ?? item.w,
        h: spec.h ?? item.h,
        fill: item.fill,
        stroke: item.stroke,
        icon: item.icon,
        text: spec.text ?? item.label,
      },
      spec.x,
      spec.y,
    );
    data = result.data;
    ids.push(result.node.id);
  }
  for (const spec of edges) {
    const from = ids[spec.from];
    const to = ids[spec.to];
    if (!from || !to) throw new Error(`szablon łączy nieistniejący węzeł: ${spec.from}→${spec.to}`);
    data = addEdge(data, from, to, {
      ...(spec.label ? { label: spec.label } : {}),
      ...(spec.style ? { style: spec.style } : {}),
      ...(spec.dashed ? { dashed: true } : {}),
    }).data;
  }
  return data;
}

export const TEMPLATES: Template[] = [
  {
    id: 'three-tier',
    label: 'Three-Tier Architecture',
    description: 'Prezentacja, logika, dane — klasyk presentation tier.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 80, y: 60, text: 'Użytkownik' },
          { shape: 'webapp', x: 300, y: 40, w: 220, h: 80, text: 'Frontend (SPA)' },
          { shape: 'apigateway', x: 300, y: 180, w: 220, h: 80, text: 'API Gateway' },
          { shape: 'backend', x: 620, y: 160, w: 220, h: 120, text: 'Serwer aplikacji' },
          { shape: 'postgres', x: 620, y: 340, text: 'PostgreSQL' },
          { shape: 'cache', x: 900, y: 180, text: 'Redis (cache)' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS' },
          { from: 1, to: 2, label: 'REST / JSON' },
          { from: 2, to: 3, label: 'HTTP' },
          { from: 3, to: 4, label: 'TCP : 5432' },
          { from: 3, to: 5, label: 'TCP : 6379' },
        ],
      ),
  },
  {
    id: 'microservices',
    label: 'Microservices Architecture',
    description: 'Mikroserwisy, gateway, kolej komunikatów i bazy per usługa.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 60, y: 140, text: 'Klient' },
          { shape: 'apigateway', x: 240, y: 120, w: 180, h: 80, text: 'API Gateway' },
          { shape: 'microservice', x: 520, y: 40, w: 180, h: 70, text: 'Order Service' },
          { shape: 'microservice', x: 520, y: 150, w: 180, h: 70, text: 'Payment Service' },
          { shape: 'microservice', x: 520, y: 260, w: 180, h: 70, text: 'User Service' },
          { shape: 'kafka', x: 800, y: 150, w: 140, h: 70, text: 'Kafka' },
          { shape: 'postgres', x: 800, y: 30, text: 'Orders DB' },
          { shape: 'postgres', x: 800, y: 250, text: 'Users DB' },
          { shape: 'mongo', x: 1000, y: 140, text: 'Payments DB' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS' },
          { from: 1, to: 2 },
          { from: 1, to: 3 },
          { from: 1, to: 4 },
          { from: 2, to: 5, label: 'events', dashed: true },
          { from: 3, to: 5, label: 'events', dashed: true },
          { from: 2, to: 6, label: 'SQL' },
          { from: 4, to: 7, label: 'SQL' },
          { from: 3, to: 8, label: 'document' },
        ],
      ),
  },
  {
    id: 'monolith',
    label: 'Monolithic Architecture',
    description: 'Jedna aplikacja, jedna baza, moduły wewnątrz procesu.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 80, y: 120, text: 'Użytkownik' },
          { shape: 'monolith', x: 300, y: 60, w: 300, h: 260, text: 'Monolit' },
          { shape: 'module', x: 330, y: 110, w: 110, h: 60, text: 'Koszyk' },
          { shape: 'module', x: 460, y: 110, w: 110, h: 60, text: 'Zamówienia' },
          { shape: 'module', x: 330, y: 200, w: 110, h: 60, text: 'Platności' },
          { shape: 'module', x: 460, y: 200, w: 110, h: 60, text: 'Użytkownicy' },
          { shape: 'postgres', x: 700, y: 140, text: 'Baza główna' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS' },
          { from: 1, to: 6, label: 'SQL' },
        ],
      ),
  },
  {
    id: 'event-driven',
    label: 'Event-Driven Architecture',
    description: 'Producent, broker, konsumenty i store zdarzeń.',
    build: () =>
      makeDiagram(
        [
          { shape: 'microservice', x: 80, y: 60, w: 180, h: 70, text: 'Producer' },
          { shape: 'eventbus', x: 360, y: 140, w: 200, h: 80, text: 'Event Bus' },
          { shape: 'microservice', x: 660, y: 40, w: 180, h: 70, text: 'Consumer A' },
          { shape: 'microservice', x: 660, y: 150, w: 180, h: 70, text: 'Consumer B' },
          { shape: 'microservice', x: 660, y: 260, w: 180, h: 70, text: 'Consumer C' },
          { shape: 'warehouse', x: 360, y: 300, w: 160, text: 'Event Store' },
        ],
        [
          { from: 0, to: 1, label: 'publish' },
          { from: 1, to: 2, label: 'subscribe', dashed: true },
          { from: 1, to: 3, label: 'subscribe', dashed: true },
          { from: 1, to: 4, label: 'subscribe', dashed: true },
          { from: 1, to: 5, label: 'zapis', dashed: true },
        ],
      ),
  },
  {
    id: 'hexagonal',
    label: 'Hexagonal Architecture',
    description: 'Rdzeń domeny w środku, adaptery wejścia/wyjścia naokoło.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 40, y: 150, text: 'Actor' },
          { shape: 'webapp', x: 240, y: 40, w: 170, h: 70, text: 'REST adapter' },
          { shape: 'worker', x: 240, y: 280, w: 170, h: 70, text: 'CLI / cron' },
          { shape: 'backend', x: 480, y: 140, w: 240, h: 140, text: 'Domain core' },
          { shape: 'postgres', x: 800, y: 60, text: 'DB adapter' },
          { shape: 'extapi', x: 800, y: 250, text: 'External adapter' },
        ],
        [
          { from: 0, to: 1 },
          { from: 0, to: 2 },
          { from: 1, to: 3, label: 'ports' },
          { from: 2, to: 3, label: 'ports' },
          { from: 3, to: 4, label: 'driving' },
          { from: 3, to: 5, label: 'driven' },
        ],
      ),
  },
  {
    id: 'clean',
    label: 'Clean Architecture',
    description: 'Warstwy dependencji: entities → use cases → interface adapters → framework.',
    build: () =>
      makeDiagram(
        [
          { shape: 'roundrect', x: 340, y: 40, w: 200, h: 70, text: 'Entities' },
          { shape: 'roundrect', x: 340, y: 150, w: 200, h: 70, text: 'Use Cases' },
          { shape: 'roundrect', x: 340, y: 260, w: 200, h: 70, text: 'Interface Adapters' },
          { shape: 'roundrect', x: 340, y: 370, w: 200, h: 70, text: 'Frameworks & Drivers' },
          { shape: 'webapp', x: 640, y: 260, w: 170, h: 70, text: 'Web' },
          { shape: 'postgres', x: 640, y: 370, text: 'DB' },
        ],
        [
          { from: 3, to: 2, label: 'zależy od' },
          { from: 2, to: 1, label: 'zależy od' },
          { from: 1, to: 0, label: 'zależy od' },
          { from: 4, to: 2 },
          { from: 5, to: 3 },
        ],
      ),
  },
  {
    id: 'cqrs',
    label: 'CQRS',
    description: 'Separacja COMMAND i QUERY: różne modele zapisu i odczytu.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 60, y: 150, text: 'Klient' },
          { shape: 'apigateway', x: 260, y: 130, w: 170, h: 80, text: 'Gateway' },
          { shape: 'microservice', x: 520, y: 40, w: 190, h: 70, text: 'Command' },
          { shape: 'microservice', x: 520, y: 240, w: 190, h: 70, text: 'Query' },
          { shape: 'postgres', x: 800, y: 30, text: 'Zapis (write DB)' },
          { shape: 'warehouse', x: 800, y: 230, w: 150, text: 'Odczyt (read model)' },
          { shape: 'kafka', x: 660, y: 140, w: 120, h: 60, text: 'Eventy' },
        ],
        [
          { from: 0, to: 1 },
          { from: 1, to: 2, label: 'commands' },
          { from: 1, to: 3, label: 'queries' },
          { from: 2, to: 4, label: 'SQL' },
          { from: 2, to: 6, label: 'events', dashed: true },
          { from: 6, to: 5, dashed: true },
          { from: 3, to: 5 },
        ],
      ),
  },
  {
    id: 'c4-context',
    label: 'C4 System Context',
    description: 'System w centrum, ludzie i systemy zewnętrzne wokół niego.',
    build: () =>
      makeDiagram(
        [
          { shape: 'c4-person', x: 80, y: 140, text: 'Klient banku' },
          { shape: 'c4-system', x: 380, y: 120, w: 240, h: 120, text: 'System bankowy' },
          { shape: 'c4-person', x: 80, y: 320, text: 'Operator' },
          { shape: 'payments', x: 720, y: 60, w: 180, h: 80, text: 'System płatności' },
          { shape: 'authsys', x: 720, y: 220, w: 180, h: 80, text: 'System autoryzacji' },
        ],
        [
          { from: 0, to: 1, label: 'Internet bankowości' },
          { from: 2, to: 1, label: 'Panel operacyjny' },
          { from: 1, to: 3, label: 'Płatności' },
          { from: 1, to: 4, label: 'Uwierzytelnianie' },
        ],
      ),
  },
  {
    id: 'c4-container',
    label: 'C4 Container Diagram',
    description: 'Kontenery systemu: SPA, API, baza, kolejka.',
    build: () =>
      makeDiagram(
        [
          { shape: 'c4-person', x: 60, y: 150, text: 'Użytkownik' },
          { shape: 'c4-container', x: 260, y: 40, w: 200, h: 80, text: 'SPA (React)' },
          { shape: 'c4-container', x: 260, y: 180, w: 200, h: 80, text: 'API (Node)' },
          { shape: 'c4-container', x: 260, y: 320, w: 200, h: 80, text: 'Worker' },
          { shape: 'c4-container', x: 560, y: 110, w: 180, h: 80, text: 'PostgreSQL' },
          { shape: 'kafka', x: 560, y: 300, w: 150, h: 70, text: 'Kafka' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS / JSON' },
          { from: 1, to: 2, label: 'REST' },
          { from: 2, to: 4, label: 'SQL' },
          { from: 3, to: 5, label: 'consume' },
          { from: 2, to: 5, label: 'produce', dashed: true },
        ],
      ),
  },
  {
    id: 'c4-component',
    label: 'C4 Component Diagram',
    description: 'Komponenty wnętrza kontenera API.',
    build: () =>
      makeDiagram(
        [
          { shape: 'c4-component', x: 120, y: 60, w: 180, h: 70, text: 'Kontroler HTTP' },
          { shape: 'c4-component', x: 120, y: 180, w: 180, h: 70, text: 'Serwis domenowy' },
          { shape: 'c4-component', x: 120, y: 300, w: 180, h: 70, text: 'Repozytorium' },
          { shape: 'postgres', x: 420, y: 300, text: 'PostgreSQL' },
          { shape: 'cache', x: 420, y: 180, text: 'Redis' },
        ],
        [
          { from: 0, to: 1 },
          { from: 1, to: 2 },
          { from: 2, to: 3, label: 'SQL' },
          { from: 1, to: 4, label: 'cache' },
        ],
      ),
  },
  {
    id: 'database',
    label: 'Database Architecture',
    description: 'Baza utama, repliki, cache i backup.',
    build: () =>
      makeDiagram(
        [
          { shape: 'backend', x: 80, y: 160, w: 180, h: 80, text: 'Aplikacja' },
          { shape: 'postgres', x: 360, y: 60, text: 'Baza główna (write)' },
          { shape: 'postgres', x: 360, y: 200, text: 'Replika (read)' },
          { shape: 'cache', x: 360, y: 320, text: 'Redis' },
          { shape: 'backup', x: 640, y: 60, text: 'Backup' },
          { shape: 'warehouse', x: 640, y: 200, w: 150, text: 'Analityka' },
        ],
        [
          { from: 0, to: 1, label: 'TCP : 5432' },
          { from: 0, to: 2, label: 'read-only' },
          { from: 0, to: 3, label: 'TCP : 6379' },
          { from: 1, to: 4, label: 'dump', dashed: true },
          { from: 1, to: 5, label: 'CDC', dashed: true },
        ],
      ),
  },
  {
    id: 'network',
    label: 'Network Architecture',
    description: 'Internet, DMZ, firewall, VPC z aplikacją i bazą.',
    build: () =>
      makeDiagram(
        [
          { shape: 'internet', x: 60, y: 160, w: 150, h: 90, text: 'Internet' },
          { shape: 'dmz', x: 280, y: 60, w: 240, h: 300, text: 'DMZ' },
          { shape: 'firewall2', x: 320, y: 110, w: 150, h: 60, text: 'Firewall' },
          { shape: 'reverseproxy', x: 320, y: 220, w: 150, h: 60, text: 'Reverse proxy' },
          { shape: 'vpc', x: 600, y: 60, w: 320, h: 300, text: 'VPC (private)' },
          { shape: 'backend', x: 660, y: 110, w: 180, h: 70, text: 'Aplikacja' },
          { shape: 'postgres', x: 660, y: 240, text: 'Baza' },
        ],
        [
          { from: 0, to: 2, label: 'HTTPS : 443' },
          { from: 2, to: 3 },
          { from: 3, to: 5, label: 'HTTP (tunnel)' },
          { from: 5, to: 6, label: 'SQL' },
        ],
      ),
  },
  {
    id: 'kubernetes',
    label: 'Kubernetes Deployment',
    description: 'Cluster, node-y, pod-y z kontenerami i ingress.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 60, y: 160, text: 'Użytkownik' },
          { shape: 'k8s', x: 240, y: 40, w: 140, h: 90, text: 'Ingress' },
          { shape: 'cluster', x: 440, y: 40, w: 420, h: 340, text: 'Kubernetes cluster' },
          { shape: 'node', x: 470, y: 90, w: 170, h: 120, text: 'Node 1' },
          { shape: 'pod', x: 490, y: 130, w: 130, h: 60, text: 'Pod (app)' },
          { shape: 'node', x: 670, y: 90, w: 170, h: 120, text: 'Node 2' },
          { shape: 'pod', x: 690, y: 130, w: 130, h: 60, text: 'Pod (app)' },
          { shape: 'postgres', x: 560, y: 270, text: 'StatefulSet DB' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS' },
          { from: 1, to: 4 },
          { from: 1, to: 6 },
          { from: 4, to: 7, label: 'SQL' },
          { from: 6, to: 7, label: 'SQL' },
        ],
      ),
  },
  {
    id: 'cloud',
    label: 'Cloud Architecture',
    description: 'Chmura: CDN, serverless, zarządzone bazy i storage.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 60, y: 160, text: 'Użytkownik' },
          { shape: 'cdn', x: 260, y: 60, w: 150, h: 80, text: 'CDN' },
          { shape: 'cloudfunction', x: 260, y: 220, w: 170, h: 80, text: 'Lambda / Function' },
          { shape: 'apim', x: 520, y: 140, w: 180, h: 80, text: 'API Management' },
          { shape: 'clouddb', x: 780, y: 60, text: 'Cloud DB' },
          { shape: 'cloudstorage', x: 780, y: 220, w: 150, h: 80, text: 'Cloud Storage' },
        ],
        [
          { from: 0, to: 1, label: 'statyka' },
          { from: 0, to: 2, label: 'HTTPS' },
          { from: 2, to: 3 },
          { from: 3, to: 4 },
          { from: 2, to: 5 },
        ],
      ),
  },
  {
    id: 'cicd',
    label: 'CI/CD Pipeline',
    description: 'Git → build → testy → registry → wdrożenie → monitoring.',
    build: () =>
      makeDiagram(
        [
          { shape: 'git', x: 60, y: 140, w: 150, h: 70, text: 'Git repository' },
          { shape: 'build', x: 270, y: 140, w: 150, h: 70, text: 'Build server' },
          { shape: 'monitoring', x: 270, y: 260, w: 150, h: 70, text: 'Testy' },
          { shape: 'registry-docker', x: 480, y: 140, w: 160, h: 70, text: 'Docker Registry' },
          { shape: 'k8s', x: 700, y: 140, w: 140, h: 80, text: 'Deploy (k8s)' },
          { shape: 'alerting', x: 700, y: 270, w: 150, h: 70, text: 'Monitoring' },
        ],
        [
          { from: 0, to: 1, label: 'push' },
          { from: 1, to: 2 },
          { from: 1, to: 3, label: 'image' },
          { from: 3, to: 4, label: 'pull' },
          { from: 4, to: 5, dashed: true },
        ],
      ),
  },
  {
    id: 'data-pipeline',
    label: 'Data Pipeline',
    description: 'Źródła → ingestion → storage → analityka.',
    build: () =>
      makeDiagram(
        [
          { shape: 'postgres', x: 60, y: 40, text: 'DB źródłowe' },
          { shape: 'extapi', x: 60, y: 170, text: 'Zewnętrzne API' },
          { shape: 'worker', x: 300, y: 100, w: 170, h: 70, text: 'Ingestion' },
          { shape: 'lake', x: 540, y: 40, w: 140, text: 'Data Lake' },
          { shape: 'warehouse', x: 540, y: 170, w: 150, text: 'Warehouse' },
          { shape: 'monitoring', x: 760, y: 100, w: 150, h: 70, text: 'BI / Raporty' },
        ],
        [
          { from: 0, to: 2, label: 'CDC' },
          { from: 1, to: 2, label: 'pull' },
          { from: 2, to: 3 },
          { from: 2, to: 4 },
          { from: 4, to: 5 },
        ],
      ),
  },
  {
    id: 'auth-flow',
    label: 'Authentication Flow',
    description: 'Logowanie: client → auth service → baza → token → API.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 60, y: 150, text: 'Użytkownik' },
          { shape: 'webapp', x: 260, y: 60, w: 180, h: 70, text: 'Frontend' },
          { shape: 'authservice', x: 260, y: 220, w: 180, h: 80, text: 'Auth Service' },
          { shape: 'postgres', x: 540, y: 230, text: 'Users DB' },
          { shape: 'apigateway', x: 540, y: 60, w: 180, h: 80, text: 'API Gateway' },
          { shape: 'backend', x: 800, y: 60, w: 180, h: 80, text: 'API biznesowe' },
        ],
        [
          { from: 0, to: 1, label: 'login' },
          { from: 1, to: 2, label: 'POST /login' },
          { from: 2, to: 3, label: 'SQL' },
          { from: 1, to: 4, label: 'token (JWT)' },
          { from: 4, to: 5, label: 'Bearer' },
        ],
      ),
  },
  {
    id: 'ecommerce',
    label: 'E-commerce Architecture',
    description: 'Sklep: frontend, gateway, mikroserwisy, kolejka, płatności.',
    build: () =>
      makeDiagram(
        [
          { shape: 'user', x: 40, y: 180, text: 'Kupujący' },
          { shape: 'webapp', x: 220, y: 60, w: 200, h: 80, text: 'Storefront' },
          { shape: 'apigateway', x: 220, y: 220, w: 200, h: 80, text: 'API Gateway' },
          { shape: 'microservice', x: 520, y: 40, w: 180, h: 70, text: 'Catalog Service' },
          { shape: 'microservice', x: 520, y: 150, w: 180, h: 70, text: 'Order Service' },
          { shape: 'microservice', x: 520, y: 260, w: 180, h: 70, text: 'Payment Service' },
          { shape: 'payments', x: 780, y: 250, w: 180, h: 80, text: 'Bramka płatnicza' },
          { shape: 'kafka', x: 780, y: 60, w: 140, h: 70, text: 'Kafka' },
          { shape: 'postgres', x: 780, y: 160, text: 'Orders DB' },
        ],
        [
          { from: 0, to: 1, label: 'HTTPS' },
          { from: 1, to: 2 },
          { from: 2, to: 3, label: 'REST' },
          { from: 2, to: 4, label: 'REST' },
          { from: 2, to: 5, label: 'REST' },
          { from: 5, to: 6, label: 'API' },
          { from: 4, to: 8, label: 'SQL' },
          { from: 4, to: 7, label: 'events', dashed: true },
        ],
      ),
  },
];

export function templateById(id: string): Template | null {
  return TEMPLATES.find((template) => template.id === id) ?? null;
}