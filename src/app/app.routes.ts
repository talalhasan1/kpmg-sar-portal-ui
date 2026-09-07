import { Routes } from '@angular/router';
import { entraAuthGuard } from './auth/entra-auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'workspace' },
  { path: 'login', loadComponent: () => import('./auth/login.component').then(m => m.LoginComponent) },
  { path: 'workspace', canActivate: [entraAuthGuard], loadComponent: () => import('./workspace/workspace.component').then(m => m.WorkspaceComponent) },
  { path: 'settings/questionnaires', canActivate: [entraAuthGuard], loadComponent: () => import('./settings/questionnaire-management.component').then(m => m.QuestionnaireManagementComponent) },
  { path: 'assessment/new', canActivate: [entraAuthGuard], loadComponent: () => import('./assessment/assessment-entry.component').then(m => m.AssessmentEntryComponent) },
  { path: 'assessment/new/manual', canActivate: [entraAuthGuard], loadComponent: () => import('./assessment/assessment.component').then(m => m.AssessmentComponent) },
  { path: 'assessment/new/excel', canActivate: [entraAuthGuard], loadComponent: () => import('./assessment/assessment-entry.component').then(m => m.AssessmentEntryComponent) },
  { path: 'sar/:id', canActivate: [entraAuthGuard], loadComponent: () => import('./sar/sar-detail.component').then(m => m.SarDetailComponent) },
  { path: 'sar/:id/ai-analysis', canActivate: [entraAuthGuard], loadComponent: () => import('./sar/ai-analysis.component').then(m => m.AiAnalysisComponent) },
  { path: 'sar/:id/vendor-reputation', canActivate: [entraAuthGuard], loadComponent: () => import('./sar/vendor-reputation.component').then(m => m.VendorReputationComponent) },
  { path: '**', redirectTo: 'workspace' }
];
