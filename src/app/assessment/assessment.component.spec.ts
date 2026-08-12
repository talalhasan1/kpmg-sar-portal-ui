import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, of } from 'rxjs';

import { AssessmentComponent } from './assessment.component';
import { AssessmentCreateRequest, AssessmentCreateResponse, ActiveIntakeQuestionnaire } from '../api/api.models';
import { SarApiService } from '../api/sar-api.service';

class FakeSarApiService {
  questionnaire = activeQuestionnaire();
  createCalls = 0;
  createPayloads: AssessmentCreateRequest[] = [];

  getActiveIntakeQuestionnaire(): Observable<ActiveIntakeQuestionnaire> {
    return of(this.questionnaire);
  }

  createAssessment(payload: AssessmentCreateRequest): Observable<AssessmentCreateResponse> {
    this.createCalls += 1;
    this.createPayloads.push(payload);
    return of({ assessmentId: 'assessment-1', workflowId: 'workflow-1', status: 'INTAKE_SAVED' });
  }
}

class FakeRouter {
  navigateCalls: unknown[][] = [];

  navigate(commands: unknown[]): Promise<boolean> {
    this.navigateCalls.push(commands);
    return Promise.resolve(true);
  }
}

describe('AssessmentComponent draft creation', () => {
  let api: FakeSarApiService;
  let router: FakeRouter;
  let component: AssessmentComponent;
  let fixture: ComponentFixture<AssessmentComponent>;

  beforeEach(() => {
    api = new FakeSarApiService();
    router = new FakeRouter();
    TestBed.configureTestingModule({
      imports: [AssessmentComponent],
      providers: [
        { provide: SarApiService, useValue: api },
        { provide: Router, useValue: router }
      ]
    });
    fixture = TestBed.createComponent(AssessmentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('saves a partial questionnaire as a draft', () => {
    setRootFields();
    component.controlFor(component.allQuestions[1]).setValue('An answered optional response');

    component.submitAssessment();

    expect(api.createCalls).toBe(1);
    expect(api.createPayloads[0].responses).toEqual([
      { questionId: 'optional-question', answerValue: 'An answered optional response' }
    ]);
  });

  it('submits zero questionnaire responses when the root fields exist', () => {
    setRootFields();

    component.submitAssessment();

    expect(api.createCalls).toBe(1);
    expect(api.createPayloads[0].responses).toEqual([]);
  });

  it('blocks creation when a technology, vendor, or product field is missing', () => {
    component.technologyNameControl.setValue('Technology');
    component.productNameControl.setValue('Product');

    component.submitAssessment();

    expect(api.createCalls).toBe(0);
    expect(component.vendorNameControl.touched).toBeTrue();
  });

  it('includes only questionnaire questions that currently have answers', () => {
    setRootFields();
    component.controlFor(component.allQuestions[0]).setValue('option-1');

    component.submitAssessment();

    expect(api.createPayloads[0].responses).toEqual([
      { questionId: 'required-question', selectedOptionId: 'option-1' }
    ]);
  });

  function setRootFields(): void {
    component.technologyNameControl.setValue('Technology');
    component.vendorNameControl.setValue('Vendor');
    component.productNameControl.setValue('Product');
  }
});

function activeQuestionnaire(): ActiveIntakeQuestionnaire {
  return {
    intakeQuestionnaireVersionId: 'intake-version-1',
    intakeVersion: '1',
    triageQuestionnaireVersionId: 'triage-version-1',
    triageVersion: '1',
    sections: [{
      sectionCode: 'general',
      questions: [
        {
          questionId: 'required-question',
          questionCode: 'required_question',
          label: 'Required question',
          responseType: 'single_select',
          required: true,
          sectionCode: 'general',
          questionOrder: 1,
          riskDomain: 'general',
          options: [{ optionId: 'option-1', optionCode: 'yes', optionLabel: 'Yes', displayOrder: 1 }]
        },
        {
          questionId: 'optional-question',
          questionCode: 'optional_question',
          label: 'Optional question',
          responseType: 'text',
          required: false,
          sectionCode: 'general',
          questionOrder: 2,
          riskDomain: 'general',
          options: []
        }
      ]
    }],
    triage: []
  };
}
