/**
 * Szablony C4: prawdziwe obiekty modelu, nie płaskie rysunki.
 *
 * Każdy szablon buduje DOKUMENT MODELU (elementy + relacje + hierarchia) oraz
 * plan widoków (nazwa, poziom, fokus). Store kładzie model jednym zapisem, a
 * widoki tworzy przez API — więc projekt założony z szablonu od razu da się
 * zagłębiać C1 → C2 → C3, exactly jak model ręcznie robiony.
 *
 * Identyfikatory w szablonach są trwałe i czytelne (`ecommerce_system`,
 * `ecommerce_order_service`…), bo plan widoków odwołuje się do nich fokusem.
 */
import type { IcePanelElement, IcePanelModel, IcePanelRelation } from '../../api/types';

export interface TemplateViewPlan {
  name: string;
  level: 'landscape' | 'c1' | 'c2' | 'c3' | 'c4' | 'deployment' | 'dynamic';
  focus: string | null;
}

export interface IcePanelTemplate {
  id: string;
  name: string;
  description: string;
  build: () => { model: IcePanelModel; views: TemplateViewPlan[] };
}

type Kind = IcePanelElement['kind'];

const el = (
  id: string,
  kind: Kind,
  name: string,
  extra: Partial<IcePanelElement> = {},
): IcePanelElement => ({
  id,
  kind,
  name,
  description: '',
  technology: '',
  responsibility: '',
  protocol: '',
  environment: '',
  owner: '',
  parent_id: null,
  props: {},
  custom_fields: [],
  ...extra,
});

const rel = (
  id: string,
  from: string,
  to: string,
  type: IcePanelRelation['type'] = 'uses',
  extra: Partial<IcePanelRelation> = {},
): IcePanelRelation => ({
  id,
  from,
  to,
  type,
  label: '',
  description: '',
  technology: '',
  protocol: '',
  interaction: 'sync',
  direction: 'unidirectional',
  dashed: false,
  props: {},
  custom_fields: [],
  ...extra,
});

const model = (elements: IcePanelElement[], relations: IcePanelRelation[]): IcePanelModel => ({
  format: 1,
  elements,
  relations,
});

// --- E-commerce ---------------------------------------------------------------------------

const ecommerce = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('ecommerce_customer', 'person', 'Klient', { description: 'Składa zamówienia przez internet.' }),
      el('ecommerce_admin', 'person', 'Administrator', { description: 'Zarządza ofertą i zamówieniami.' }),
      el('ecommerce_system', 'software_system', 'Platforma e-commerce', {
        description: 'Sprzedaż online: katalog, koszyk, zamówienia, płatności.',
      }),
      el('ecommerce_payment', 'external_system', 'Bramka płatności', { description: 'Zewnętrzny operator płatności.' }),
      el('ecommerce_warehouse', 'external_system', 'System magazynowy', { description: 'Stany magazynowe i wysyłka.' }),
      el('ecommerce_web', 'container', 'Aplikacja web', { parent_id: 'ecommerce_system', technology: 'React', description: 'Sklep po stronie przeglądarki.' }),
      el('ecommerce_mobile', 'container', 'Aplikacja mobile', { parent_id: 'ecommerce_system', technology: 'React Native', description: 'Sklep na telefon.' }),
      el('ecommerce_gateway', 'container', 'API Gateway', { parent_id: 'ecommerce_system', technology: 'Kong', description: 'Jedyne wejście API.' }),
      el('ecommerce_orders', 'container', 'Order Service', { parent_id: 'ecommerce_system', technology: 'Node.js', description: 'Cykl życia zamówień.' }),
      el('ecommerce_payments', 'container', 'Payment Service', { parent_id: 'ecommerce_system', technology: 'Node.js', description: 'Obsługa płatności.' }),
      el('ecommerce_postgres', 'container', 'PostgreSQL', { parent_id: 'ecommerce_system', technology: 'PostgreSQL 16', description: 'Baza zamówień i ofert.' }),
      el('ecommerce_redis', 'container', 'Redis', { parent_id: 'ecommerce_system', technology: 'Redis 7', description: 'Koszyki i sesje.' }),
      el('ecommerce_kafka', 'container', 'Kafka', { parent_id: 'ecommerce_system', technology: 'Kafka 3', description: 'Zdarzenia zamówień.' }),
      el('ecommerce_order_controller', 'component', 'Order Controller', { parent_id: 'ecommerce_orders', description: 'Endpointy REST zamówień.' }),
      el('ecommerce_order_app', 'component', 'Order Application Service', { parent_id: 'ecommerce_orders', description: 'Logika biznesowa zamówień.' }),
      el('ecommerce_order_repo', 'component', 'Order Repository', { parent_id: 'ecommerce_orders', description: 'Dostęp do danych zamówień.' }),
      el('ecommerce_payment_client', 'component', 'Payment Integration', { parent_id: 'ecommerce_orders', description: 'Łącze do bramki płatności.' }),
      el('ecommerce_event_publisher', 'component', 'Event Publisher', { parent_id: 'ecommerce_orders', description: 'Publikuje zdarzenia zamówień.' }),
    ],
    [
      rel('ecommerce_r1', 'ecommerce_customer', 'ecommerce_system', 'uses'),
      rel('ecommerce_r2', 'ecommerce_admin', 'ecommerce_system', 'uses'),
      rel('ecommerce_r3', 'ecommerce_system', 'ecommerce_payment', 'sends_data_to'),
      rel('ecommerce_r4', 'ecommerce_system', 'ecommerce_warehouse', 'sends_data_to'),
      rel('ecommerce_r5', 'ecommerce_customer', 'ecommerce_web', 'uses'),
      rel('ecommerce_r6', 'ecommerce_mobile', 'ecommerce_gateway', 'calls'),
      rel('ecommerce_r7', 'ecommerce_web', 'ecommerce_gateway', 'calls'),
      rel('ecommerce_r8', 'ecommerce_gateway', 'ecommerce_orders', 'calls'),
      rel('ecommerce_r9', 'ecommerce_gateway', 'ecommerce_payments', 'calls'),
      rel('ecommerce_r10', 'ecommerce_orders', 'ecommerce_postgres', 'delivers_data_to'),
      rel('ecommerce_r11', 'ecommerce_orders', 'ecommerce_kafka', 'publishes', { interaction: 'async' }),
      rel('ecommerce_r12', 'ecommerce_payments', 'ecommerce_payment', 'calls'),
      rel('ecommerce_r13', 'ecommerce_web', 'ecommerce_redis', 'uses'),
      rel('ecommerce_r14', 'ecommerce_order_controller', 'ecommerce_order_app', 'calls'),
      rel('ecommerce_r15', 'ecommerce_order_app', 'ecommerce_order_repo', 'calls'),
      rel('ecommerce_r16', 'ecommerce_order_app', 'ecommerce_payment_client', 'calls'),
      rel('ecommerce_r17', 'ecommerce_event_publisher', 'ecommerce_kafka', 'publishes', { interaction: 'async' }),
    ],
  ),
  views: [
    { name: 'Krajobraz', level: 'landscape', focus: null },
    { name: 'Kontekst platformy', level: 'c1', focus: 'ecommerce_system' },
    { name: 'Kontenery platformy', level: 'c2', focus: 'ecommerce_system' },
    { name: 'Komponenty Order Service', level: 'c3', focus: 'ecommerce_orders' },
  ],
});

// --- Banking -----------------------------------------------------------------------------

const banking = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('banking_customer', 'person', 'Klient banku', { description: 'Korzysta z bankowości online i mobilnej.' }),
      el('banking_teller', 'person', 'Pracownik oddziału', { description: 'Obsługuje klienta w oddziale.' }),
      el('banking_system', 'software_system', 'System bankowości', { description: 'Konta, płatności, kredyty.' }),
      el('banking_core', 'external_system', 'System core banking', { description: 'Główna księga banku (legacy).' }),
      el('banking_bgn', 'external_system', 'BGN / raportowanie', { description: 'Raporty do banku centralnego.' }),
      el('banking_web', 'container', 'Bankowość online', { parent_id: 'banking_system', technology: 'React' }),
      el('banking_mobile', 'container', 'Aplikacja mobilna', { parent_id: 'banking_system', technology: 'Swift / Kotlin' }),
      el('banking_api', 'container', 'API kanałów', { parent_id: 'banking_system', technology: 'Spring Boot' }),
      el('banking_ledger', 'container', 'Ledger', { parent_id: 'banking_system', technology: 'PostgreSQL', description: 'Księgi główne kont.' }),
      el('banking_payments', 'container', 'Silnik płatności', { parent_id: 'banking_system', technology: 'Java', description: 'Przelewy i zlecenia.' }),
      el('banking_auth', 'container', 'Autoryzacja', { parent_id: 'banking_system', technology: 'Keycloak', description: 'Logowanie i sesje.' }),
      el('banking_auth_controller', 'component', 'Auth Controller', { parent_id: 'banking_auth', description: 'Endpointy logowania.' }),
      el('banking_auth_token', 'component', 'Token Service', { parent_id: 'banking_auth', description: 'Wydaje i unieważnia tokeny.' }),
    ],
    [
      rel('banking_r1', 'banking_customer', 'banking_web', 'uses'),
      rel('banking_r2', 'banking_customer', 'banking_mobile', 'uses'),
      rel('banking_r3', 'banking_teller', 'banking_system', 'uses'),
      rel('banking_r4', 'banking_web', 'banking_api', 'calls'),
      rel('banking_r5', 'banking_mobile', 'banking_api', 'calls'),
      rel('banking_r6', 'banking_api', 'banking_ledger', 'delivers_data_to'),
      rel('banking_r7', 'banking_api', 'banking_payments', 'calls'),
      rel('banking_r8', 'banking_payments', 'banking_core', 'sends_data_to'),
      rel('banking_r9', 'banking_system', 'banking_bgn', 'delivers_data_to'),
      rel('banking_r10', 'banking_api', 'banking_auth', 'uses'),
      rel('banking_r11', 'banking_auth_controller', 'banking_auth_token', 'calls'),
    ],
  ),
  views: [
    { name: 'Krajobraz', level: 'landscape', focus: null },
    { name: 'Kontekst bankowości', level: 'c1', focus: 'banking_system' },
    { name: 'Kontenery bankowości', level: 'c2', focus: 'banking_system' },
    { name: 'Komponenty autoryzacji', level: 'c3', focus: 'banking_auth' },
  ],
});

// --- SaaS --------------------------------------------------------------------------------

const saas = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('saas_user', 'person', 'Użytkownik końcowy', { description: 'Pracuje w aplikacji SaaS.' }),
      el('saas_admin', 'person', 'Administrator tenanta', { description: 'Zarządza organizacją.' }),
      el('saas_system', 'software_system', 'Platforma SaaS', { description: 'Wielotenantowa aplikacja webowa.' }),
      el('saas_stripe', 'external_system', 'Stripe', { description: 'Płatności subskrypcyjne.' }),
      el('saas_auth0', 'external_system', 'Auth0', { description: 'Zewnętrzny dostawca tożsamości.' }),
      el('saas_web', 'container', 'Aplikacja web', { parent_id: 'saas_system', technology: 'Next.js' }),
      el('saas_api', 'container', 'API', { parent_id: 'saas_system', technology: 'NestJS' }),
      el('saas_workers', 'container', 'Workery', { parent_id: 'saas_system', technology: 'BullMQ', description: 'Zadania w tle.' }),
      el('saas_db', 'container', 'PostgreSQL', { parent_id: 'saas_system', technology: 'PostgreSQL', description: 'Dane tenantów.' }),
      el('saas_blob', 'container', 'Pamięć masowa', { parent_id: 'saas_system', technology: 'S3', description: 'Pliki użytkowników.' }),
      el('saas_tenant_router', 'component', 'Tenant Router', { parent_id: 'saas_api', description: 'Wychwytuje tenant z żądania.' }),
      el('saas_usage_tracker', 'component', 'Usage Tracker', { parent_id: 'saas_workers', description: 'Licznik zużycia subskrypcji.' }),
    ],
    [
      rel('saas_r1', 'saas_user', 'saas_web', 'uses'),
      rel('saas_r2', 'saas_admin', 'saas_web', 'uses'),
      rel('saas_r3', 'saas_web', 'saas_api', 'calls'),
      rel('saas_r4', 'saas_api', 'saas_db', 'delivers_data_to'),
      rel('saas_r5', 'saas_api', 'saas_blob', 'delivers_data_to'),
      rel('saas_r6', 'saas_workers', 'saas_db', 'uses'),
      rel('saas_r7', 'saas_system', 'saas_stripe', 'sends_data_to'),
      rel('saas_r8', 'saas_system', 'saas_auth0', 'uses'),
      rel('saas_r9', 'saas_tenant_router', 'saas_api', 'calls'),
      rel('saas_r10', 'saas_usage_tracker', 'saas_stripe', 'calls'),
    ],
  ),
  views: [
    { name: 'Krajobraz', level: 'landscape', focus: null },
    { name: 'Kontekst platformy', level: 'c1', focus: 'saas_system' },
    { name: 'Kontenery platformy', level: 'c2', focus: 'saas_system' },
    { name: 'Komponenty API', level: 'c3', focus: 'saas_api' },
  ],
});

// --- Microservices ------------------------------------------------------------------------

const microservices = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('micro_user', 'person', 'Użytkownik', {}),
      el('micro_system', 'software_system', 'Krajobraz mikroserwisów', { description: 'Zestaw niezależnie wdrażanych serwisów.' }),
      el('micro_edge', 'external_system', 'CDN / edge', { description: 'Dystrybucja treści.' }),
      el('micro_users', 'container', 'User Service', { parent_id: 'micro_system', technology: 'Go' }),
      el('micro_catalog', 'container', 'Catalog Service', { parent_id: 'micro_system', technology: 'Go' }),
      el('micro_orders', 'container', 'Order Service', { parent_id: 'micro_system', technology: 'Java' }),
      el('micro_notify', 'container', 'Notification Service', { parent_id: 'micro_system', technology: 'Node.js' }),
      el('micro_bus', 'container', 'Broker zdarzeń', { parent_id: 'micro_system', technology: 'RabbitMQ' }),
      el('micro_gateway', 'container', 'API Gateway', { parent_id: 'micro_system', technology: 'Envoy' }),
      el('micro_users_db', 'container', 'Baza userów', { parent_id: 'micro_system', technology: 'PostgreSQL' }),
      el('micro_orders_db', 'container', 'Baza zamówień', { parent_id: 'micro_system', technology: 'PostgreSQL' }),
      el('micro_auth_validator', 'component', 'Auth Validator', { parent_id: 'micro_gateway', description: 'Sprawdza tokeny.' }),
      el('micro_route_table', 'component', 'Route Table', { parent_id: 'micro_gateway', description: 'Mapowanie tras na serwisy.' }),
    ],
    [
      rel('micro_r1', 'micro_user', 'micro_edge', 'uses'),
      rel('micro_r2', 'micro_edge', 'micro_gateway', 'calls'),
      rel('micro_r3', 'micro_gateway', 'micro_users', 'calls'),
      rel('micro_r4', 'micro_gateway', 'micro_catalog', 'calls'),
      rel('micro_r5', 'micro_gateway', 'micro_orders', 'calls'),
      rel('micro_r6', 'micro_users', 'micro_users_db', 'delivers_data_to'),
      rel('micro_r7', 'micro_orders', 'micro_orders_db', 'delivers_data_to'),
      rel('micro_r8', 'micro_orders', 'micro_bus', 'publishes', { interaction: 'async' }),
      rel('micro_r9', 'micro_bus', 'micro_notify', 'consumes', { interaction: 'async' }),
      rel('micro_r10', 'micro_auth_validator', 'micro_users', 'calls'),
      rel('micro_r11', 'micro_route_table', 'micro_gateway', 'contains'),
    ],
  ),
  views: [
    { name: 'Krajobraz', level: 'landscape', focus: null },
    { name: 'Mikroserwisy C2', level: 'c2', focus: 'micro_system' },
    { name: 'Komponenty gatewaya', level: 'c3', focus: 'micro_gateway' },
  ],
});

// --- Event-Driven ---------------------------------------------------------------------------

const eventDriven = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('events_producer_ui', 'person', 'Użytkownik aplikacji', {}),
      el('events_system', 'software_system', 'Platforma zdarzeniowa', { description: 'Producent i konsument zdarzeń.' }),
      el('events_kafka', 'container', 'Kafka', { parent_id: 'events_system', technology: 'Kafka', description: 'Log zdarzeń.' }),
      el('events_producer', 'container', 'Producer Service', { parent_id: 'events_system', technology: 'Python', description: 'Wysyła zdarzenia domenowe.' }),
      el('events_consumer', 'container', 'Consumer Service', { parent_id: 'events_system', technology: 'Python', description: 'Przetwarza zdarzenia.' }),
      el('events_store', 'container', 'Store zdarzeń', { parent_id: 'events_system', technology: 'ClickHouse', description: 'Analiza historyczna.' }),
      el('events_dlq', 'container', 'Dead-letter queue', { parent_id: 'events_system', technology: 'Kafka', description: 'Zdarzenia, które się nie powiodły.' }),
      el('events_serializer', 'component', 'Serializer', { parent_id: 'events_producer', description: 'Avro / JSON schema.' }),
      el('events_retry', 'component', 'Retry Handler', { parent_id: 'events_consumer', description: 'Ponawia nieudane przetwarzanie.' }),
    ],
    [
      rel('events_r1', 'events_producer_ui', 'events_producer', 'uses'),
      rel('events_r2', 'events_producer', 'events_kafka', 'publishes', { interaction: 'async' }),
      rel('events_r3', 'events_kafka', 'events_consumer', 'consumes', { interaction: 'async' }),
      rel('events_r4', 'events_consumer', 'events_store', 'delivers_data_to'),
      rel('events_r5', 'events_consumer', 'events_dlq', 'sends_data_to', { interaction: 'async' }),
      rel('events_r6', 'events_serializer', 'events_producer', 'contains'),
      rel('events_r7', 'events_retry', 'events_consumer', 'contains'),
    ],
  ),
  views: [
    { name: 'Kontekst', level: 'c1', focus: 'events_system' },
    { name: 'Topologia zdarzeń', level: 'c2', focus: 'events_system' },
    { name: 'Dynamiczny: produkcja', level: 'dynamic', focus: 'events_system' },
  ],
});

// --- Monolith ------------------------------------------------------------------------------

const monolith = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('mono_user', 'person', 'Użytkownik', {}),
      el('mono_admin', 'person', 'Administrator', {}),
      el('mono_system', 'software_system', 'Aplikacja monolityczna', { description: 'Jedna wdrażana całość.' }),
      el('mono_web', 'container', 'Warstwa web', { parent_id: 'mono_system', technology: 'ASP.NET', description: 'Kontrollery i widoki.' }),
      el('mono_domain', 'container', 'Domena', { parent_id: 'mono_system', technology: 'C#', description: 'Logika biznesowa.' }),
      el('mono_db', 'container', 'SQL Server', { parent_id: 'mono_system', technology: 'SQL Server', description: 'Jedna baza.' }),
      el('mono_scheduler', 'container', 'Scheduler', { parent_id: 'mono_system', technology: 'Hangfire', description: 'Zadania cykliczne.' }),
      el('mono_controller', 'component', 'Główny kontroler', { parent_id: 'mono_web', description: 'Obsługuje żądania HTTP.' }),
      el('mono_service', 'component', 'Serwis domenowy', { parent_id: 'mono_domain', description: 'Przypadki użycia.' }),
      el('mono_repository', 'component', 'Repozytorium', { parent_id: 'mono_domain', description: 'Dostęp do SQL Server.' }),
    ],
    [
      rel('mono_r1', 'mono_user', 'mono_web', 'uses'),
      rel('mono_r2', 'mono_admin', 'mono_web', 'uses'),
      rel('mono_r3', 'mono_web', 'mono_domain', 'calls'),
      rel('mono_r4', 'mono_domain', 'mono_db', 'delivers_data_to'),
      rel('mono_r5', 'mono_scheduler', 'mono_domain', 'calls'),
      rel('mono_r6', 'mono_controller', 'mono_service', 'calls'),
      rel('mono_r7', 'mono_service', 'mono_repository', 'calls'),
    ],
  ),
  views: [
    { name: 'Kontekst', level: 'c1', focus: 'mono_system' },
    { name: 'Wnętrze monolitu', level: 'c2', focus: 'mono_system' },
    { name: 'Komponenty domeny', level: 'c3', focus: 'mono_domain' },
  ],
});

// --- Three-Tier ---------------------------------------------------------------------------

const threeTier = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('tier_user', 'person', 'Użytkownik', {}),
      el('tier_system', 'software_system', 'Aplikacja trzywarstwowa', { description: 'Prezentacja, logika, dane.' }),
      el('tier_presentation', 'container', 'Warstwa prezentacji', { parent_id: 'tier_system', technology: 'React', description: 'UI w przeglądarce.' }),
      el('tier_logic', 'container', 'Warstwa logiki', { parent_id: 'tier_system', technology: 'Spring Boot', description: 'Reguły biznesowe.' }),
      el('tier_data', 'container', 'Warstwa danych', { parent_id: 'tier_system', technology: 'MyBatis', description: 'Mapowanie na bazę.' }),
      el('tier_db', 'container', 'Baza danych', { parent_id: 'tier_system', technology: 'MySQL', description: 'Trwała pamięć.' }),
      el('tier_view_model', 'component', 'Model widoku', { parent_id: 'tier_presentation', description: 'Dane dla komponentów UI.' }),
      el('tier_validator', 'component', 'Validator', { parent_id: 'tier_logic', description: 'Sprawdzanie reguł.' }),
    ],
    [
      rel('tier_r1', 'tier_user', 'tier_presentation', 'uses'),
      rel('tier_r2', 'tier_presentation', 'tier_logic', 'calls'),
      rel('tier_r3', 'tier_logic', 'tier_data', 'calls'),
      rel('tier_r4', 'tier_data', 'tier_db', 'delivers_data_to'),
      rel('tier_r5', 'tier_view_model', 'tier_presentation', 'contains'),
      rel('tier_r6', 'tier_validator', 'tier_logic', 'contains'),
    ],
  ),
  views: [
    { name: 'Trzy warstwy', level: 'c2', focus: 'tier_system' },
    { name: 'Komponenty logiki', level: 'c3', focus: 'tier_logic' },
  ],
});

// --- IoT -----------------------------------------------------------------------------------

const iot = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('iot_operator', 'person', 'Operator zakładu', {}),
      el('iot_system', 'software_system', 'Platforma IoT', { description: 'Zbieranie i analiza telemetrii.' }),
      el('iot_device', 'external_system', 'Czujniki / PGK', { description: 'Urządzenia pomiarowe z hali.' }),
      el('iot_mqtt', 'container', 'Broker MQTT', { parent_id: 'iot_system', technology: 'Mosquitto', description: 'Wejście telemetrii.' }),
      el('iot_ingest', 'container', 'Ingest Service', { parent_id: 'iot_system', technology: 'Go', description: 'Przetwarza surowe pomiary.' }),
      el('iot_timeseries', 'container', 'Baza szeregów czasowych', { parent_id: 'iot_system', technology: 'TimescaleDB', description: 'Pomiar w czasie.' }),
      el('iot_dashboard', 'container', 'Dashboard', { parent_id: 'iot_system', technology: 'Grafana', description: 'Wizualizacje i alarmy.' }),
      el('iot_rules', 'container', 'Rule Engine', { parent_id: 'iot_system', technology: 'Rust', description: 'Progi i alarmy.' }),
      el('iot_parser', 'component', 'Protokół Parser', { parent_id: 'iot_ingest', description: 'Dekoduje ramki czujników.' }),
      el('iot_window', 'component', 'Window Aggregator', { parent_id: 'iot_ingest', description: 'Okna czasowe pomiarów.' }),
    ],
    [
      rel('iot_r1', 'iot_device', 'iot_mqtt', 'publishes', { interaction: 'async' }),
      rel('iot_r2', 'iot_mqtt', 'iot_ingest', 'consumes', { interaction: 'async' }),
      rel('iot_r3', 'iot_ingest', 'iot_timeseries', 'delivers_data_to'),
      rel('iot_r4', 'iot_rules', 'iot_timeseries', 'uses'),
      rel('iot_r5', 'iot_dashboard', 'iot_timeseries', 'uses'),
      rel('iot_r6', 'iot_operator', 'iot_dashboard', 'uses'),
      rel('iot_r7', 'iot_parser', 'iot_ingest', 'contains'),
      rel('iot_r8', 'iot_window', 'iot_ingest', 'contains'),
    ],
  ),
  views: [
    { name: 'Platforma IoT', level: 'c2', focus: 'iot_system' },
    { name: 'Ingest w środku', level: 'c3', focus: 'iot_ingest' },
  ],
});

// --- Data Processing ---------------------------------------------------------------------

const dataPlatform = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('data_analyst', 'person', 'Analityk', {}),
      el('data_engineer', 'person', 'Inżynier danych', {}),
      el('data_platform', 'software_system', 'Platforma danych', { description: 'ETL i analityka.' }),
      el('data_sources', 'external_system', 'Systemy źródłowe', { description: 'CRM, ERP, logi.' }),
      el('data_lake', 'container', 'Data lake', { parent_id: 'data_platform', technology: 'S3 / Delta', description: 'Surowe dane.' }),
      el('data_etl', 'container', 'Pipeline ETL', { parent_id: 'data_platform', technology: 'Airflow', description: 'Ekstrakcja i transformacje.' }),
      el('data_warehouse', 'container', 'Hurtownia', { parent_id: 'data_platform', technology: 'Snowflake', description: 'Dane modelowane.' }),
      el('data_bi', 'container', 'Narzędzie BI', { parent_id: 'data_platform', technology: 'Metabase', description: 'Raporty i pulpit.' }),
      el('data_extractor', 'component', 'Extractor', { parent_id: 'data_etl', description: 'Pobiera przyrosty.' }),
      el('data_transformer', 'component', 'Transformer', { parent_id: 'data_etl', description: 'Czyszczenie i scalanie.' }),
    ],
    [
      rel('data_r1', 'data_sources', 'data_etl', 'delivers_data_to'),
      rel('data_r2', 'data_etl', 'data_lake', 'delivers_data_to'),
      rel('data_r3', 'data_lake', 'data_warehouse', 'delivers_data_to'),
      rel('data_r4', 'data_warehouse', 'data_bi', 'delivers_data_to'),
      rel('data_r5', 'data_analyst', 'data_bi', 'uses'),
      rel('data_r6', 'data_engineer', 'data_etl', 'uses'),
      rel('data_r7', 'data_extractor', 'data_etl', 'contains'),
      rel('data_r8', 'data_transformer', 'data_etl', 'contains'),
    ],
  ),
  views: [
    { name: 'Platforma danych', level: 'c2', focus: 'data_platform' },
    { name: 'Pipeline ETL', level: 'c3', focus: 'data_etl' },
  ],
});

// --- Authentication ------------------------------------------------------------------------

const authPlatform = (): { model: IcePanelModel; views: TemplateViewPlan[] } => ({
  model: model(
    [
      el('auth_user', 'person', 'Użytkownik', { description: 'Loguje się do systemów.' }),
      el('auth_system', 'software_system', 'Platforma tożsamości', { description: 'SSO, MFA, session.' }),
      el('auth_apps', 'external_system', 'Aplikacje klienckie', { description: 'Systemy korzystające z logowania.' }),
      el('auth_idp', 'container', 'IdP', { parent_id: 'auth_system', technology: 'Keycloak', description: 'Urząd tożsamości.' }),
      el('auth_mfa', 'container', 'Serwer MFA', { parent_id: 'auth_system', technology: 'Go', description: 'Drugie składniki logowania.' }),
      el('auth_token', 'container', 'Token Service', { parent_id: 'auth_system', technology: 'Node.js', description: 'Wydanie i odnowienie tokenów.' }),
      el('auth_users_db', 'container', 'Baza kont', { parent_id: 'auth_system', technology: 'PostgreSQL', description: 'Konta i credentials.' }),
      el('auth_oidc', 'component', 'OIDC Endpoint', { parent_id: 'auth_idp', description: 'Standardowe endpointy logowania.' }),
      el('auth_totp', 'component', 'TOTP Generator', { parent_id: 'auth_mfa', description: 'Kody jednorazowe.' }),
    ],
    [
      rel('auth_r1', 'auth_user', 'auth_system', 'uses'),
      rel('auth_r2', 'auth_apps', 'auth_system', 'uses'),
      rel('auth_r3', 'auth_idp', 'auth_users_db', 'uses'),
      rel('auth_r4', 'auth_idp', 'auth_mfa', 'calls'),
      rel('auth_r5', 'auth_idp', 'auth_token', 'calls'),
      rel('auth_r6', 'auth_token', 'auth_users_db', 'uses'),
      rel('auth_r7', 'auth_oidc', 'auth_idp', 'contains'),
      rel('auth_r8', 'auth_totp', 'auth_mfa', 'contains'),
    ],
  ),
  views: [
    { name: 'Kontekst tożsamości', level: 'c1', focus: 'auth_system' },
    { name: 'Wnętrze IdP', level: 'c2', focus: 'auth_system' },
  ],
});

// --- rejestr ------------------------------------------------------------------------------

export const ICEPANEL_TEMPLATES: IcePanelTemplate[] = [
  { id: 'ecommerce', name: 'E-commerce', description: 'Sklep internetowy: web, mobile, zamówienia, płatności, events.', build: ecommerce },
  { id: 'banking', name: 'Banking', description: 'Bankowość online i mobilna, ledger, core banking.', build: banking },
  { id: 'saas', name: 'SaaS Platform', description: 'Wielotenantowa platforma: API, workery, subskrypcje.', build: saas },
  { id: 'microservices', name: 'Microservices', description: 'Krajobraz mikroserwisów z gatewayem i brokerem.', build: microservices },
  { id: 'event-driven', name: 'Event-Driven', description: 'Producent i konsument zdarzeń na Kafka.', build: eventDriven },
  { id: 'monolith', name: 'Monolithic', description: 'Monolit: web, domena, scheduler, jedna baza.', build: monolith },
  { id: 'three-tier', name: 'Three-Tier', description: 'Prezentacja, logika, dane — klasyka.', build: threeTier },
  { id: 'iot', name: 'IoT Platform', description: 'Telemetria z czujników: MQTT, ingest, time-series.', build: iot },
  { id: 'data-platform', name: 'Data Processing', description: 'ETL, data lake, hurtownia, BI.', build: dataPlatform },
  { id: 'auth', name: 'Authentication', description: 'SSO, MFA, tokeny, baza kont.', build: authPlatform },
];

export function templateById(id: string): IcePanelTemplate | undefined {
  return ICEPANEL_TEMPLATES.find((template) => template.id === id);
}
