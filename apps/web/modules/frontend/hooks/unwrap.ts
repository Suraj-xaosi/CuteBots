
export class ActionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ActionError"
  }




}

type Failure = { ok: false; error: string }

export async function unwrap<T>(pending: Promise<{ ok: true; data: T } | Failure>): Promise<T> {
  const result = await pending
  if (!result.ok) throw new ActionError(result.error)
  return result.data
}




export async function unwrapVoid(pending: Promise<{ ok: true } | Failure>): Promise<void> {
  const result = await pending
  if (!result.ok) throw new ActionError(result.error)
}
