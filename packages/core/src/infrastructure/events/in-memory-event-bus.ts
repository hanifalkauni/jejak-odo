import type { DomainEvent, IDomainEventBus } from '../../domain/events/domain-events.js';

type EventHandler<T extends DomainEvent['type']> = (
  event: Extract<DomainEvent, { type: T }>,
) => Promise<void>;

export class InMemoryDomainEventBus implements IDomainEventBus {
  private readonly handlers = new Map<
    DomainEvent['type'],
    Array<(event: DomainEvent) => Promise<void>>
  >();

  subscribe<T extends DomainEvent['type']>(
    eventType: T,
    handler: EventHandler<T>,
  ): void {
    const existing = this.handlers.get(eventType) ?? [];
    existing.push(handler as (event: DomainEvent) => Promise<void>);
    this.handlers.set(eventType, existing);
  }

  async publish(event: DomainEvent): Promise<void> {
    const list = this.handlers.get(event.type);
    if (!list || list.length === 0) {
      return;
    }
    for (const handler of list) {
      await handler(event);
    }
  }
}
