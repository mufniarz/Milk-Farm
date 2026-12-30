import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { FarmContextService } from '../../core/services/farm-context.service';
import { TeamService } from '../../core/services/team.service';
import { FarmDeletionCardComponent } from './farm-deletion-card.component';

describe('FarmDeletionCardComponent', () => {
  let fixture: ComponentFixture<FarmDeletionCardComponent>;
  let component: FarmDeletionCardComponent;
  let teamService: jasmine.SpyObj<TeamService>;
  let router: Router;

  beforeEach(async () => {
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'requestFarmDeletion',
    ]);
    teamService.requestFarmDeletion.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        scheduledDeletionAt: 1_700_000_000_000,
        restorePath: '/restore-farm?farm=farm-1&token=token-123',
        subscriptionCanceled: false,
        notificationsSent: 1,
        notificationsFailed: 0,
        ownerEmailSent: true,
        profileCleanupFailed: 0,
      }),
    );

    await TestBed.configureTestingModule({
      imports: [FarmDeletionCardComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        {
          provide: FarmContextService,
          useValue: {
            activeFarmId: signal('farm-1'),
            activeFarmName: signal('Old Farm'),
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    fixture = TestBed.createComponent(FarmDeletionCardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('requires the exact farm name and acknowledgement before deletion', () => {
    const button = fixture.nativeElement.querySelector(
      '#delete-farm-submit',
    ) as HTMLButtonElement;
    expect(button.disabled).toBeTrue();

    component.onTypedName('old farm');
    component.setAcknowledged(true);
    fixture.detectChanges();
    expect(component.canSubmit()).toBeFalse();
    expect(button.disabled).toBeTrue();

    component.onTypedName('Old Farm');
    fixture.detectChanges();
    expect(component.canSubmit()).toBeTrue();
    expect(button.disabled).toBeFalse();

    component.setAcknowledged(false);
    fixture.detectChanges();
    expect(component.canSubmit()).toBeFalse();
  });

  it('requests deletion, then sends the owner to the restore page', async () => {
    component.onTypedName(' Old Farm ');
    component.setAcknowledged(true);

    await component.deleteFarm();
    fixture.detectChanges();

    expect(teamService.requestFarmDeletion).toHaveBeenCalledWith(
      'farm-1',
      'Old Farm',
    );
    expect(router.navigateByUrl).toHaveBeenCalledWith(
      '/restore-farm?farm=farm-1&token=token-123',
    );
    expect(component.busy()).toBeFalse();
    expect(component.error()).toBe('');
  });

  it('shows the server error and stays on the page when deletion fails', async () => {
    teamService.requestFarmDeletion.and.returnValue(
      Promise.reject(new Error('This farm is billed manually.')),
    );
    component.onTypedName('Old Farm');
    component.setAcknowledged(true);

    await component.deleteFarm();
    fixture.detectChanges();

    expect(component.error()).toContain('billed manually');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.busy()).toBeFalse();
  });
});
