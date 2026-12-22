type Delivery = { deliveryMinDays?: number | null; deliveryMaxDays?: number | null }

export function DeliveryEstimate({ deliveryMinDays: min, deliveryMaxDays: max }: Delivery) {
  if (min == null && max == null) return <>Estimate unavailable</>
  if (min == null) return <>Up to {max} days</>
  if (max == null) return <>From {min} days</>
  if (min === max) return <>{min} {min === 1 ? 'day' : 'days'}</>
  return <>{min}–{max} days</>
}
