/**
 * Pola inspektora właściwości per typ elementu.
 *
 * Inspektor rysuje się z TEJ listy: zaznaczysz bazę danych — dostajesz silnik,
 * wersję, port i replikację; zaznaczysz mikroserwis — odpowiedzialność, język,
 * endpoint i zależności. Pola własne (dowolne klucz–wartość) człowiek dodaje
 * w panelu, a zapis ląduje w `custom_fields` węzła.
 */

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'color' | 'checkbox';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  /** Podpowiedź pod polem. */
  hint?: string;
}

const ENVIRONMENTS = ['production', 'staging', 'development', 'test', 'disaster recovery'];
const PROTOCOLS = ['HTTP', 'HTTPS', 'REST', 'gRPC', 'GraphQL', 'TCP', 'UDP', 'WebSocket', 'AMQP', 'MQTT', 'SQL', 'SFTP'];
const AUTH_MODES = ['none', 'API key', 'Bearer token', 'OAuth2', 'mTLS', 'basic auth'];

export const FIELD_SETS: Record<string, FieldDef[]> = {
  database: [
    { key: 'engine', label: 'Typ silnika', type: 'text', hint: 'np. PostgreSQL 16' },
    { key: 'version', label: 'Wersja', type: 'text' },
    { key: 'host', label: 'Adres', type: 'text' },
    { key: 'port', label: 'Port', type: 'number' },
    { key: 'schema', label: 'Schemat', type: 'text', hint: 'np. public' },
    { key: 'replication', label: 'Replikacja', type: 'select', options: ['brak', 'read replica', 'cluster', 'sharding'] },
    { key: 'backup', label: 'Backup', type: 'select', options: ['brak', 'dzienny', 'co godzinę', 'ciągły (WAL)'] },
    { key: 'owner', label: 'Właściciel', type: 'text' },
    { key: 'environment', label: 'Środowisko', type: 'select', options: ENVIRONMENTS },
  ],
  microservice: [
    { key: 'responsibility', label: 'Odpowiedzialność', type: 'textarea' },
    { key: 'api', label: 'API', type: 'text', hint: 'np. /api/v1/orders' },
    { key: 'language', label: 'Język programowania', type: 'text' },
    { key: 'framework', label: 'Framework', type: 'text' },
    { key: 'endpoint', label: 'Endpoint', type: 'text' },
    { key: 'port', label: 'Port', type: 'number' },
    { key: 'dependencies', label: 'Zależności', type: 'textarea', hint: 'od czego zależy usługa' },
    { key: 'owner', label: 'Właściciel', type: 'text' },
    { key: 'environment', label: 'Środowisko', type: 'select', options: ENVIRONMENTS },
  ],
  service: [
    { key: 'responsibility', label: 'Odpowiedzialność', type: 'textarea' },
    { key: 'technology', label: 'Technologia', type: 'text' },
    { key: 'endpoint', label: 'Endpoint', type: 'text' },
    { key: 'port', label: 'Port', type: 'number' },
    { key: 'owner', label: 'Właściciel', type: 'text' },
    { key: 'environment', label: 'Środowisko', type: 'select', options: ENVIRONMENTS },
  ],
  api: [
    { key: 'method', label: 'Metoda HTTP', type: 'select', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WebSocket', 'RPC'] },
    { key: 'endpoint', label: 'Endpoint', type: 'text', hint: 'np. /api/v1/users/{id}' },
    { key: 'request', label: 'Request', type: 'textarea', hint: 'format żądania' },
    { key: 'response', label: 'Response', type: 'textarea', hint: 'format odpowiedzi' },
    { key: 'auth', label: 'Autoryzacja', type: 'select', options: AUTH_MODES },
    { key: 'format', label: 'Format danych', type: 'select', options: ['JSON', 'XML', 'protobuf', 'grpc', 'form'] },
    { key: 'version', label: 'Wersja', type: 'text' },
  ],
  server: [
    { key: 'host', label: 'Host', type: 'text' },
    { key: 'ip', label: 'Adres IP', type: 'text' },
    { key: 'os', label: 'System operacyjny', type: 'text' },
    { key: 'resources', label: 'Zasoby', type: 'text', hint: 'np. 4 vCPU / 8 GB' },
    { key: 'environment', label: 'Środowisko', type: 'select', options: ENVIRONMENTS },
    { key: 'owner', label: 'Właściciel', type: 'text' },
  ],
  network: [
    { key: 'ip', label: 'Adres / sieć', type: 'text', hint: 'np. 10.0.0.0/24' },
    { key: 'vlan', label: 'VLAN', type: 'text' },
    { key: 'protocol', label: 'Protokół', type: 'select', options: PROTOCOLS },
    { key: 'port', label: 'Port', type: 'number' },
    { key: 'zone', label: 'Strefa', type: 'select', options: ['public', 'dmz', 'private', 'management'] },
  ],
  person: [
    { key: 'name', label: 'Imię i nazwisko / rola', type: 'text' },
    { key: 'email', label: 'Kontakt', type: 'text' },
    { key: 'team', label: 'Zespół', type: 'text' },
  ],
  container: [
    { key: 'kind', label: 'Rodzaj granicy', type: 'select', options: ['system', 'domena', 'subsystem', 'bounded context', 'moduł', 'środowisko', 'strefa sieciowa', 'klaster', 'trust boundary'] },
    { key: 'trust', label: 'Trust boundary', type: 'checkbox' },
    { key: 'description', label: 'Opis', type: 'textarea' },
  ],
  uml: [
    { key: 'stereotype', label: 'Stereotyp', type: 'text', hint: 'np. «interface»' },
    { key: 'visibility', label: 'Widoczność', type: 'select', options: ['public', 'private', 'protected', 'package'] },
  ],
  generic: [
    { key: 'description', label: 'Opis', type: 'textarea' },
    { key: 'docs', label: 'Link do dokumentacji', type: 'text' },
    { key: 'owner', label: 'Właściciel', type: 'text' },
  ],
};

/** Pola konektora: protokół, port, endpoint, autoryzacja… */
export const EDGE_FIELD_SET: FieldDef[] = [
  { key: 'protocol', label: 'Protokół', type: 'select', options: PROTOCOLS },
  { key: 'port', label: 'Port', type: 'number' },
  { key: 'endpoint', label: 'Endpoint', type: 'text' },
  { key: 'direction', label: 'Kierunek przepływu', type: 'select', options: ['one-way', 'two-way', 'request/response', 'pub/sub'] },
  { key: 'format', label: 'Format danych', type: 'text', hint: 'np. JSON, protobuf' },
  { key: 'frequency', label: 'Częstotliwość', type: 'text', hint: 'np. continuous, co 5 min' },
  { key: 'auth', label: 'Sposób autoryzacji', type: 'select', options: AUTH_MODES },
  { key: 'notes', label: 'Dodatkowe informacje', type: 'textarea' },
];

/** Zbiór pól dla elementu biblioteki (bez zbędnych pytań). */
export function fieldsFor(category: string, fields?: string): FieldDef[] {
  const name = fields ?? defaultFieldsFor(category);
  return FIELD_SETS[name] ?? FIELD_SETS.generic;
}

function defaultFieldsFor(category: string): string {
  switch (category) {
    case 'database':
      return 'database';
    case 'network':
      return 'network';
    case 'people':
      return 'person';
    case 'devops':
      return 'server';
    case 'uml':
    case 'c4':
      return 'uml';
    default:
      return 'generic';
  }
}