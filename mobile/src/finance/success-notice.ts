export type SuccessNotice = { message: string; source: string; target?: string };

export type SuccessDelivery = {
  notice: SuccessNotice;
  destination?: string;
};

export function visibleSuccessNotice(delivery: SuccessDelivery | undefined, route: string, focused: boolean, surface = route) {
  if (focused && delivery && delivery.notice.source !== route &&
      (delivery.notice.target === undefined || delivery.notice.target === route) &&
      (delivery.destination === undefined || delivery.destination === surface)) return delivery.notice;
}

export function claimSuccessNotice<T extends SuccessDelivery>(delivery: T | undefined, notice: SuccessNotice, route: string, surface = route) {
  if (delivery?.notice !== notice || delivery.destination || !visibleSuccessNotice(delivery, route, true, surface)) return delivery;
  return { ...delivery, destination: surface };
}

export function dismissSuccessNotice<T extends SuccessDelivery>(delivery: T | undefined, notice: SuccessNotice) {
  return delivery?.notice === notice ? undefined : delivery;
}
