import type { AuState } from '@/types/models';

export interface VaccineMilestone {
  key: string;
  ageLabel: string;
  dueMonths: number;
  vaccines: string;
  saNote?: string;
}

// South Australia (SA Health) & Australian National Immunisation Program (NIP) Childhood Schedule
export const AU_NIP_SCHEDULE: VaccineMilestone[] = [
  {
    key: 'birth',
    ageLabel: 'Birth',
    dueMonths: 0,
    vaccines: 'Hepatitis B (H-B-Vax II / Engerix-B)'
  },
  {
    key: '2m',
    ageLabel: '2 months (from 6 weeks)',
    dueMonths: 2,
    vaccines: 'Infanrix hexa (DTPa-hepB-IPV-Hib), Prevenar 13 (Pneumococcal), Rotarix (Rotavirus)',
    saNote: 'SA also funds Bexsero (Meningococcal B) at 6 weeks / 2 months'
  },
  {
    key: '4m',
    ageLabel: '4 months',
    dueMonths: 4,
    vaccines: 'Infanrix hexa, Prevenar 13, Rotarix',
    saNote: 'SA-funded Bexsero (Meningococcal B) dose 2'
  },
  {
    key: '6m',
    ageLabel: '6 months',
    dueMonths: 6,
    vaccines: 'Infanrix hexa, Annual Influenza (seasonal, from 6m)'
  },
  {
    key: '12m',
    ageLabel: '12 months',
    dueMonths: 12,
    vaccines: 'Priorix / M-M-R II (MMR), Nimenrix (Meningococcal ACWY), Prevenar 13',
    saNote: 'SA-funded Bexsero (Meningococcal B) booster at 12 months'
  },
  {
    key: '18m',
    ageLabel: '18 months',
    dueMonths: 18,
    vaccines: 'ActHIB (Hib), Priorix-Tetra / ProQuad (MMRV), Infanrix / Tripacel (DTPa)'
  },
  {
    key: '4y',
    ageLabel: '4 years',
    dueMonths: 48,
    vaccines: 'Infanrix IPV / Quadracel (DTPa-IPV)'
  }
];

export function getVaccineDueDate(dob: string, dueMonths: number): string {
  const base = new Date(`${dob}T12:00:00`);
  if (Number.isNaN(base.getTime())) return '';
  base.setMonth(base.getMonth() + dueMonths);
  return base.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getScheduleForState(state: AuState) {
  return AU_NIP_SCHEDULE.map((item) => ({
    ...item,
    stateNote: state === 'SA' ? item.saNote : undefined
  }));
}
