import { connect } from './connect';
import type {
  Page,
  PendingCertificate,
  PendingProposal,
  SkillCategory,
  SkillLevel,
  StaffSkillCategory,
  StudentProfile,
} from './types';

export async function loadCategories(): Promise<SkillCategory[]> {
  const api = await connect();
  return (await api.get<{ data: SkillCategory[] }>('/skills')).data.data;
}

export async function loadOwnSkills() {
  const api = await connect();
  const [profile, categories] = await Promise.all([
    api.get<{ data: StudentProfile }>('/me/student-profile'),
    loadCategories(),
  ]);
  const { skills, certificates, proposals } = profile.data.data;
  return { skills, certificates, proposals, categories };
}

const OWN = '/me/student-skills';
export const addSkill = async (input: { skillId: string; level: SkillLevel }) =>
  (await connect()).post(OWN, input);
export const changeLevel = async (skillId: string, level: SkillLevel) =>
  (await connect()).patch(`${OWN}/${skillId}`, { level });
export const removeSkill = async (skillId: string) => (await connect()).delete(`${OWN}/${skillId}`);
export async function sendCertificate(skillId: string, document: File): Promise<void> {
  const form = new FormData();
  form.set('document', document);
  const api = await connect();
  await api.post(`${OWN}/${skillId}/certificate`, form, { timeout: 120_000 });
}
export const proposeSkill = async (input: { name: string; categoryId: string }) =>
  (await connect()).post('/me/skill-proposals', input);

/** All categories and skills, hidden ones too. Only for administrators. */
export async function loadTaxonomy(): Promise<StaffSkillCategory[]> {
  const api = await connect();
  return (await api.get<{ data: StaffSkillCategory[] }>('/admin/skill-categories')).data.data;
}
export const createCategory = async (input: { name: string }) =>
  (await connect()).post('/admin/skill-categories', input);
export const updateCategory = async (id: string, changes: { name?: string; isActive?: boolean }) =>
  (await connect()).patch(`/admin/skill-categories/${id}`, changes);
export const createSkill = async (input: { name: string; categoryId: string }) =>
  (await connect()).post('/admin/skills', input);
export const updateSkill = async (
  id: string,
  changes: { name?: string; categoryId?: string; isActive?: boolean },
) => (await connect()).patch(`/admin/skills/${id}`, changes);

export async function loadProposals(cursor?: string): Promise<Page<PendingProposal>> {
  const api = await connect();
  return (await api.get<Page<PendingProposal>>('/admin/skill-proposals', { params: { cursor } }))
    .data;
}
export async function loadCertificates(cursor?: string): Promise<Page<PendingCertificate>> {
  const api = await connect();
  return (
    await api.get<Page<PendingCertificate>>('/admin/skill-certificates', { params: { cursor } })
  ).data;
}
export async function loadFile(id: string): Promise<Blob> {
  const api = await connect();
  return (await api.get<Blob>(`/files/${id}`, { responseType: 'blob', timeout: 120_000 })).data;
}

type Reviewed = 'skill-proposals' | 'skill-certificates';
export const approveItem = async (kind: Reviewed, id: string) =>
  (await connect()).post(`/admin/${kind}/${id}/approve`);
export const rejectItem = async (kind: Reviewed, id: string, reason: string) =>
  (await connect()).post(`/admin/${kind}/${id}/reject`, { reason });
