import { updateUser } from '@/lib/session';

import { connect } from './connect';
import type {
  ClientProfile,
  PublicClient,
  PublicStudent,
  StudentProfile,
  University,
  User,
} from './types';

/** Null empties a field. Leave a field out to keep it. */
export type StudentChanges = Partial<
  Pick<
    StudentProfile,
    | 'universityId'
    | 'graduationDate'
    | 'programme'
    | 'batch'
    | 'biography'
    | 'portfolioUrl'
    | 'availabilityStatus'
  >
>;
export type ClientChanges = Partial<
  Pick<
    ClientProfile,
    'organizationName' | 'organizationType' | 'website' | 'contactPerson' | 'biography'
  >
>;

async function refreshUser(): Promise<User> {
  const { data } = await (await connect()).get<{ data: User }>('/me');
  updateUser(data.data);
  return data.data;
}

export async function loadStudentEditor() {
  const api = await connect();
  const [user, profile, universities] = await Promise.all([
    refreshUser(),
    api.get<{ data: StudentProfile }>('/me/student-profile'),
    api.get<{ data: University[] }>('/universities'),
  ]);
  return { user, profile: profile.data.data, universities: universities.data.data };
}

export async function saveStudent(fullName: string | null, changes: StudentChanges): Promise<void> {
  const api = await connect();
  if (fullName !== null) await api.patch('/me', { fullName });
  await api.patch('/me/student-profile', changes);
}

export async function loadClientEditor(): Promise<ClientProfile> {
  const api = await connect();
  return (await api.get<{ data: ClientProfile }>('/me/client-profile')).data.data;
}

export async function saveClient(changes: ClientChanges): Promise<void> {
  await (await connect()).patch('/me/client-profile', changes);
  await refreshUser();
}

export async function loadStudent(id: string): Promise<PublicStudent> {
  const api = await connect();
  return (await api.get<{ data: PublicStudent }>(`/students/${encodeURIComponent(id)}`)).data.data;
}

export async function loadClient(id: string): Promise<PublicClient> {
  const api = await connect();
  return (await api.get<{ data: PublicClient }>(`/clients/${encodeURIComponent(id)}`)).data.data;
}
