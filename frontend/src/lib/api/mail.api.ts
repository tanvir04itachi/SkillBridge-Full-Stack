import { connect } from './connect';
import type { Page, SimulatedEmail } from './types';

export async function loadInbox(cursor?: string): Promise<Page<SimulatedEmail>> {
  const api = await connect();
  return (await api.get<Page<SimulatedEmail>>('/dev/mail-inbox', { params: { cursor } })).data;
}
