import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { FarmContextService } from '../../core/services/farm-context.service';
import { FarmRole } from '../../core/models/user.model';
import { FarmService } from '../../core/services/farm.service';
import { FarmSettingsComponent } from './farm-settings.component';

describe('FarmSettingsComponent', () => {
  let fixture: ComponentFixture<FarmSettingsComponent>;
  let component: FarmSettingsComponent;
  let farmService: jasmine.SpyObj<FarmService>;
  let role: WritableSignal<FarmRole | null>;

  beforeEach(async () => {
    role = signal<FarmRole | null>('owner');
    farmService = jasmine.createSpyObj<FarmService>('FarmService', [
      'getFarmName',
      'updateFarmName',
    ]);
    farmService.getFarmName.and.returnValue(Promise.resolve('Old Farm'));
    farmService.updateFarmName.and.returnValue(Promise.resolve('New Farm'));

    await TestBed.configureTestingModule({
      imports: [FarmSettingsComponent],
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: FarmService, useValue: farmService },
        {
          provide: FarmContextService,
          useValue: {
            activeFarmId: signal('farm-1'),
            activeRole: role,
            loading: signal(false),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FarmSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads the current name and saves a trimmed rename', async () => {
    expect(component.farmName()).toBe('Old Farm');
    expect(component.canSave()).toBeFalse();

    component.onNameChange('  New Farm  ');
    expect(component.canSave()).toBeTrue();
    await component.save();
    fixture.detectChanges();

    expect(farmService.updateFarmName).toHaveBeenCalledWith('New Farm');
    expect(component.farmName()).toBe('New Farm');
    expect(component.saved()).toBeTrue();
  });

  it('shows the name read-only for roles that cannot manage the farm', () => {
    role.set('consultant');
    fixture.detectChanges();

    expect(component.canEdit()).toBeFalse();
    expect(fixture.nativeElement.querySelector('#farm-name-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('#farm-name-display').textContent).toContain('Old Farm');
    expect(fixture.nativeElement.querySelector('#farm-name-save')).toBeNull();
  });
});
