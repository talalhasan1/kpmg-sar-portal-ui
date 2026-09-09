import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { QuestionnaireVersion } from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';
import { QuestionnaireManagementComponent } from './questionnaire-management.component';

class FakeSarApiService {
  getActiveQuestionnaire() { return of(questionnaire('active')); }
  getQuestionnaireVersions() { return of([]); }
  getQuestionnaireDraft() { return of(null); }
  getTriageRiskDomains() { return of(['Access Control']); }
}
class FakeEntraAuthService { isAdmin = signal(true); }

describe('QuestionnaireManagementComponent', () => {
  let component: QuestionnaireManagementComponent;
  let fixture: ComponentFixture<QuestionnaireManagementComponent>;
  let auth: FakeEntraAuthService;

  beforeEach(() => {
    auth = new FakeEntraAuthService();
    TestBed.configureTestingModule({
      imports: [QuestionnaireManagementComponent],
      providers: [
        provideRouter([]),
        { provide: SarApiService, useClass: FakeSarApiService },
        { provide: EntraAuthService, useValue: auth }
      ]
    });
    fixture = TestBed.createComponent(QuestionnaireManagementComponent);
    component = fixture.componentInstance;
  });

  it('hides management controls from non-administrators', () => {
    auth.isAdmin.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Administrator access required');
    expect(fixture.nativeElement.textContent).not.toContain('Create new version');
  });

  it('creates an Intake text question with a valid default section', () => {
    fixture.detectChanges();
    component.draft = questionnaire('draft');

    component.addQuestion();

    const question = component.draft.questions[0];
    expect(question.responseType).toBe('text');
    expect(question.sectionCode).toBe('general');
    expect(question.isRequired).toBeFalse();
  });

  it('creates a required dropdown Triage question with a scoring weight', () => {
    fixture.detectChanges();
    component.type = 'triage';
    component.draft = questionnaire('draft');

    component.addQuestion();

    const question = component.draft.questions[0];
    expect(question.responseType).toBe('single_select');
    expect(question.isRequired).toBeTrue();
    expect(question.questionWeight).toBe(1);
    expect(question.sectionCode).toBe('triage');
  });

  it('omits non-scoring fields from Intake option payloads', () => {
    component.draft = questionnaire('draft');
    const payload = (component as any).questionPayload({
      questionId: '', questionCode: '', questionText: 'Does the solution use SSO?', responseType: 'single_select', isRequired: true,
      sectionCode: 'security_access', questionOrder: 1, riskDomain: null, questionWeight: null, whyItMatters: null, isVisible: true,
      options: [{ optionId: 'option-1', optionCode: 'yes', optionLabel: 'Yes', displayOrder: 1, riskWeight: null, riskBand: 'low', riskSignal: 'Not used for Intake.' }]
    });

    expect(payload.options[0]).toEqual({ optionId: 'option-1', optionLabel: 'Yes', displayOrder: 1 });
    expect(Object.prototype.hasOwnProperty.call(payload.options[0], 'riskWeight')).toBeFalse();
    expect(Object.prototype.hasOwnProperty.call(payload.options[0], 'riskBand')).toBeFalse();
    expect(Object.prototype.hasOwnProperty.call(payload.options[0], 'riskSignal')).toBeFalse();
  });

  it('keeps riskWeight in Triage option payloads', () => {
    component.type = 'triage';
    component.draft = questionnaire('draft');
    const payload = (component as any).questionPayload({
      questionId: '', questionCode: '', questionText: 'Is privileged access required?', responseType: 'single_select', isRequired: true,
      sectionCode: 'triage', questionOrder: 1, riskDomain: 'Access Control', questionWeight: 4, whyItMatters: null, isVisible: true,
      options: [{ optionId: '', optionCode: '', optionLabel: 'Yes', displayOrder: 1, riskWeight: 5 }]
    });

    expect(payload.options[0]).toEqual({ optionLabel: 'Yes', displayOrder: 1, riskWeight: 5 });
  });
});

function questionnaire(status: 'active' | 'draft'): QuestionnaireVersion {
  return {
    questionnaireVersionId: 'version-1', questionnaireType: 'intake', version: '1', status,
    basedOnVersionId: null, lockVersion: 1, createdAt: null, updatedAt: null, publishedAt: null,
    lowRiskThresholdPct: null, mediumRiskThresholdPct: null, questions: []
  };
}