import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { PendingChange } from './offline-store';
import { MuscleWeekComponent } from './muscle-week.component';
import { By } from '@angular/platform-browser';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent, HttpClientTestingModule],
    }).compileComponents();
  });

  it('creates the mobile app shell', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.activeTab()).toBe('today');
  });

  it('labels a cached dashboard and refreshes it on reconnect even with nothing queued', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const today = app.today();
    const cached = { ...today, date: '2026-10-28' };
    spyOn(app.offline, 'init').and.resolveTo();
    spyOn(app.offline, 'getCached').and.callFake(async (key) => key === 'today' ? cached as never : null);
    spyOn(app.offline, 'getPending').and.resolveTo([]);
    spyOn(app.offline, 'cache').and.resolveTo();
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    http.expectOne('/api/today/').flush({}, { status: 503, statusText: 'Unavailable' });
    http.match(() => true).forEach((request) => request.flush([], { status: 503, statusText: 'Unavailable' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Showing data saved on this device for Oct 28');
    expect(app.offline.pendingCount()).toBe(0);

    window.dispatchEvent(new Event('online'));
    http.expectOne('/api/today/').flush(today);
    http.match(() => true).forEach((request) => request.flush([], { status: 503, statusText: 'Unavailable' }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(app.today().date).toBe(today.date);
    expect(fixture.nativeElement.textContent).not.toContain('Could not refresh your dashboard');
  });

  it('updates the Muscles tab immediately after logging and removing an offline set', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    spyOn(app, 'ngOnInit').and.stub();
    spyOn(app.offline, 'cache').and.resolveTo();
    spyOn(app.offline, 'getPending').and.resolveTo([]);
    spyOn(app.offline, 'enqueue').and.resolveTo('saved');
    app.activeWorkout.set({ id: 'current', name: 'Full Body A', started_at: new Date().toISOString(), completed_at: null, workout_exercises: [] });
    fixture.detectChanges();
    const muscles = fixture.debugElement.query(By.directive(MuscleWeekComponent)).componentInstance as MuscleWeekComponent;
    expect(muscles.totalSets()).toBe(0);
    const row = app.workoutRows(app.activeWorkout()!).find((item) => item.family === 'chest')!;
    app.entryFor(row).weight = 1;
    app.entryFor(row).unit = 'plate';
    app.entryFor(row).reps = 9;
    await app.saveWorkoutRowSet(row);
    app.setTab('muscles');
    fixture.detectChanges();
    expect(muscles.totalSets()).toBe(1);
    expect(muscles.groupFor('chest').count).toBe(1);
    expect(muscles.groupFor('chest').exercises[0].sessions[0].inProgress).toBeTrue();
    spyOn(window, 'confirm').and.returnValue(true);
    await app.removeWorkoutRow(app.workoutRows(app.activeWorkout()!)[0]);
    fixture.detectChanges();
    expect(muscles.totalSets()).toBe(0);
  });

  it('includes both Full Body sessions in the workout day dropdown', () => {
    const fixture = TestBed.createComponent(AppComponent);
    spyOn(fixture.componentInstance, 'ngOnInit').and.stub();
    fixture.componentInstance.activeSheet.set('workout');
    fixture.detectChanges();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.sheet select');
    expect([...select.options].map((option) => option.text)).toEqual(['Upper A', 'Upper B', 'Lower A', 'Lower B', 'Full Body A', 'Full Body B', 'Custom']);
  });

  for (const name of ['Full Body A', 'Full Body B']) {
    it(`shows the eleven optional full-body rows after starting ${name}`, async () => {
      const fixture = TestBed.createComponent(AppComponent);
      const app = fixture.componentInstance;
      spyOn(app, 'ngOnInit').and.stub();
      spyOn(app.offline, 'cache').and.resolveTo();
      spyOn(app.offline, 'getPending').and.resolveTo([]);
      spyOn(app.offline, 'enqueue').and.resolveTo('saved');
      app.workoutName = name;
      await app.startWorkout();
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('.active-workout-head h2')?.textContent).toBe(name);
      expect(root.querySelectorAll('.training-row').length).toBe(0);
      expect(app.workoutMuscleGroups().flatMap((group) => group.rows).map((row) => row.label)).toEqual([
        'Chest', 'Traps / chest-supported row', 'Lats', 'Shoulder', 'Bicep', 'Triceps', 'Abs', 'Glutes', 'Quads', 'Hamstrings', 'Calves',
      ]);
      expect(app.workoutRows(app.activeWorkout()!).map((row) => row.label)).toEqual([
        'Chest', 'Traps / chest-supported row', 'Lats', 'Quads', 'Hamstrings', 'Glutes', 'Abs', 'Calves', 'Bicep', 'Triceps', 'Shoulder',
      ]);
      expect(app.activeWorkout()!.workout_exercises).toEqual([]);
    });
  }

  it('filters both the overview and map for upper and lower workouts', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    spyOn(app, 'ngOnInit').and.stub();
    app.activeTab.set('workout');
    const workout = { id: 1, started_at: new Date().toISOString(), completed_at: null, workout_exercises: [] };
    const root: HTMLElement = fixture.nativeElement;
    const bodyRegion = (name: string) => root.querySelector(`.workout-body-card g[aria-label^="${name}:"]`);
    const overviewNames = () => [...root.querySelectorAll('.workout-overview-row > span:first-child')].map((row) => row.textContent);
    app.activeWorkout.set({ ...workout, name: 'Upper A' });
    fixture.detectChanges();
    expect(overviewNames()).toEqual(['Chest', 'Traps / upper back', 'Lats', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs']);
    expect(bodyRegion('Chest')).toBeTruthy();
    expect(bodyRegion('Quads')).toBeNull();
    expect(root.querySelector('.workout-body-pair svg')?.getAttribute('viewBox')).toBe('12 5 216 232');

    app.activeWorkout.set({ ...workout, name: 'Lower B' });
    fixture.detectChanges();
    expect(overviewNames()).toEqual(['Abs', 'Glutes', 'Quads', 'Hamstrings', 'Calves', 'Adductors', 'Abductors']);
    expect(bodyRegion('Quads')).toBeTruthy();
    expect(bodyRegion('Chest')).toBeNull();
    expect(root.querySelector('.workout-body-pair svg')?.getAttribute('viewBox')).toBe('61 145 118 307');
  });

  it('cancels a new workout immediately and queues a deletion for the same draft', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    spyOn(app, 'ngOnInit').and.stub();
    const cache = spyOn(app.offline, 'cache').and.resolveTo();
    spyOn(app.offline, 'getPending').and.resolveTo([]);
    const enqueue = spyOn(app.offline, 'enqueue').and.resolveTo('saved');
    const confirm = spyOn(window, 'confirm');
    const previous = { id: 7, name: 'Upper B', started_at: new Date().toISOString(), completed_at: new Date().toISOString(), workout_exercises: [] };
    app['serverWorkouts'] = [previous];
    await app.startWorkout();
    const active = app.activeWorkout()!;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cancel-workout')).toBeTruthy();
    await app.cancelWorkout();
    expect(confirm).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledWith('workout_delete', { server_id: undefined, workout_client_id: active.client_id }, active.client_id!);
    expect(cache).toHaveBeenCalledWith('activeDraft', null);
    expect(app.activeWorkout()).toBeNull();
    expect(app.workouts()).toEqual([previous]);
  });

  it('shows the latest matching exercise and can expand to three sessions', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const exercise = (id: number) => ({ id, exercise: { id, name: 'Chest fly' }, notes: 'Seat 4',
      sets: [{ id, set_number: 1, weight: 25, weight_unit: 'lb', reps: 8 }] });
    const workout = (id: number, date: string) => ({ id, name: 'Upper B', started_at: date,
      completed_at: date, workout_exercises: [exercise(id)] });
    app.activeWorkout.set(workout(4, '2026-09-22T12:00:00Z'));
    app.workouts.set([workout(4, '2026-09-22T12:00:00Z'), workout(3, '2026-09-21T12:00:00Z'),
      workout(2, '2026-09-20T12:00:00Z'), workout(1, '2026-09-19T12:00:00Z')]);
    app.selectExercise(exercise(4));
    expect(app.selectedExerciseHistory.map((item) => item.workout.id)).toEqual([3]);
    app.showThreeSessions = true;
    expect(app.selectedExerciseHistory.map((item) => item.workout.id)).toEqual([3, 2, 1]);
  });

  it('shows workout management actions before the exercise list and opens the editor', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    app.activeTab.set('progress');
    app.viewedWorkout.set({ id: 1, name: 'Upper B', started_at: '2026-09-21T12:00:00Z',
      completed_at: '2026-09-21T13:00:00Z', workout_exercises: [{ id: 2,
        exercise: { id: 3, name: 'Chest fly' }, notes: '', sets: [{ id: 4, set_number: 1,
          weight: 25, weight_unit: 'lb', reps: 7 }] }] });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const actions = root.querySelector('.history-manage-actions');
    const exercise = root.querySelector('.history-full-exercise');
    expect(actions).toBeTruthy();
    expect(exercise).toBeTruthy();
    expect(actions!.compareDocumentPosition(exercise!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actions!.textContent).toContain('Delete this day');
    (actions!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('.history-editor')).toBeTruthy();
    expect(root.textContent).toContain('Remove exercise');
  });

  it('shows the multiplied nutrition before logging fractional servings', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    app.foodForm = { name: 'Yogurt', meal_type: 'breakfast', calories: 140, protein: 12.5, carbs: 16, fat: 2.2,
      sugar: 10, added_sugar: 4 };
    app.foodServings = 1.5;
    app.foodSource = 'label';
    expect(app.canAddFood).toBeTrue();
    expect(app.foodTotals).toEqual({ calories: 210, protein: 18.75, carbs: 24, fat: 3.3, sugar: 15, added_sugar: 6 });
    app.foodForm.protein = null;
    expect(app.canAddFood).toBeFalse();
  });

  it('shows parsed set details in the Notes import preview', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.componentInstance.activeSheet.set('import');
    fixture.componentInstance.importPreview.set({ workouts: [{ date: '2026-09-21', name: 'Upper B',
      exercises: [{ name: 'Chest fly', notes: 'Seat 4',
        sets: [{ set_number: 1, weight: '25', weight_unit: 'lb', reps: 7 }] }] }], warnings: [] });
    fixture.detectChanges();
    const preview: HTMLElement = fixture.nativeElement.querySelector('.preview-workout');
    expect(preview).toBeTruthy();
    expect(preview.textContent).toContain('25 lb × 7 reps');
    expect(preview.textContent).toContain('Seat 4');
  });

  it('logs an optional lower-body row first, preserves plate units, and removes it offline', async () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    spyOn(app.offline, 'cache').and.resolveTo();
    spyOn(app.offline, 'getPending').and.resolveTo([]);
    spyOn(app.offline, 'enqueue').and.resolveTo('saved');
    app.activeWorkout.set({ id: 'workout-1', client_id: 'workout-1', name: 'Lower A',
      started_at: '2026-09-24T12:00:00Z', completed_at: null, workout_exercises: [] });
    const calf = app.workoutRows(app.activeWorkout()!).find((row) => row.family === 'calf_raise')!;
    const entry = app.entryFor(calf);
    entry.weight = 2.25;
    entry.unit = 'plate';
    entry.reps = 8;
    await app.saveWorkoutRowSet(calf);
    const workout = app.activeWorkout()!;
    expect(workout.workout_exercises.length).toBe(1);
    expect(app.workoutRows(workout)[0].family).toBe('calf_raise');
    expect(workout.workout_exercises[0].sets[0].weight_unit).toBe('plate');
    expect(workout.workout_exercises[0].sets[0].weight).toBe(2.25);
    expect(app.recordedExercises(workout).length).toBe(1);
    spyOn(window, 'confirm').and.returnValue(true);
    await app.removeWorkoutRow(app.workoutRows(workout)[0]);
    expect(app.activeWorkout()!.workout_exercises.length).toBe(0);
  });

  it('times from the most recently logged set', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    app.activeWorkout.set({ id: 1, name: 'Upper B', started_at: '2026-09-24T12:00:00Z',
      completed_at: null, workout_exercises: [{ id: 2, exercise: { id: 3, name: 'Chest fly' }, notes: '',
        sets: [{ id: 4, set_number: 1, weight: 25, weight_unit: 'lb', reps: 7,
          performed_at: '2026-09-24T12:10:00Z' }] }] });
    app.clockNow.set(Date.parse('2026-09-24T12:11:23Z'));
    expect(app.lastSetTimer).toEqual({ label: 'Since last set', value: '01:23' });
  });

  it('saves a typed full-body machine for future dropdowns without logging an exercise', async () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const enqueue = spyOn(app.offline, 'enqueue').and.resolveTo('saved');
    app.activeWorkout.set({ id: 'current', name: 'Full Body A', started_at: '2026-10-06T12:00:00Z', completed_at: null, workout_exercises: [] });
    const chest = app.workoutRows(app.activeWorkout()!).find((row) => row.family === 'chest')!;
    app.selectWorkoutOption(chest, '__new__');
    app.entryFor(chest).newName = '  New chest machine  ';
    await app.saveExerciseOption(chest);
    expect(enqueue).toHaveBeenCalledWith('exercise_option', { name: 'New chest machine', muscle_group: 'chest' });
    expect(app.entryFor(chest).name).toBe('New chest machine');
    expect(app.activeWorkout()!.workout_exercises.length).toBe(0);
    app.activeWorkout.set({ ...app.activeWorkout()!, id: 'next', name: 'Full Body B' });
    expect(app.workoutRows(app.activeWorkout()!).find((row) => row.family === 'chest')!.options).toContain('New chest machine');
  });

  it('restores a saved machine from the server catalog and keeps it in its row when logged', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    app.exerciseOptions.set([{ name: 'New row machine', muscle_group: 'chest_supported_row' }]);
    app.activeWorkout.set({ id: 'current', name: 'Full Body B', started_at: '2026-10-06T12:00:00Z', completed_at: null,
      workout_exercises: [{ id: 'row', exercise: { id: 'machine', name: 'New row machine' }, notes: '',
        sets: [{ id: 'set', set_number: 1, weight: 60, weight_unit: 'lb', reps: 8 }] }] });
    const rows = app.workoutRows(app.activeWorkout()!);
    expect(rows.length).toBe(11);
    expect(rows[0].family).toBe('chest_supported_row');
    expect(rows[0].options).toContain('Chest supported row');
  });

  it('restores a queued option after restarting offline and finishes only logged full-body rows', async () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const pending: PendingChange[] = [{ id: 'option', kind: 'exercise_option', createdAt: 1,
      payload: { name: 'New hamstring machine', muscle_group: 'hamstrings' } }];
    spyOn(app.offline, 'cache').and.resolveTo();
    spyOn(app.offline, 'enqueue').and.callFake(async (kind, payload, id = 'saved') => {
      const index = pending.findIndex((change) => change.id === id);
      if (index >= 0) pending.splice(index, 1);
      pending.push({ id, kind, payload: structuredClone(payload), createdAt: 2 });
      return id;
    });
    spyOn(app.offline, 'getPending').and.callFake(async () => structuredClone(pending));
    app.activeWorkout.set({ id: 'current', name: 'Full Body A', started_at: '2026-10-06T12:00:00Z', completed_at: null, workout_exercises: [] });
    const row = app.workoutRows(app.activeWorkout()!).find((item) => item.family === 'hamstrings')!;
    app.entryFor(row).reps = 8;
    await app.saveWorkoutRowSet(row);
    expect(app.workoutRows(app.activeWorkout()!).find((item) => item.family === 'hamstrings')!.options).toContain('New hamstring machine');
    await app.finishWorkout();
    const completed = app.workouts().find((day) => day.name === 'Full Body A')!;
    expect(completed.completed_at).toBeTruthy();
    expect(completed.workout_exercises.length).toBe(1);
    expect(completed.workout_exercises[0].sets.length).toBe(1);
  });

  it('filters only ambiguous imported days for review', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const workout = (id: number, notes: string, weight: number | null) => ({ id, name: 'Upper B',
      started_at: '2026-09-21T12:00:00Z', completed_at: '2026-09-21T13:00:00Z',
      workout_exercises: [{ id, exercise: { id, name: 'Chest fly' }, notes,
        sets: [{ id, set_number: 1, weight, weight_unit: 'lb', reps: 25 }] }] });
    app.workouts.set([workout(1, 'lb; seat 4', null), workout(2, 'seat 4', 25)]);
    expect(app.importReviewCount).toBe(1);
    app.reviewImportsOnly = true;
    expect(app.visibleWorkoutHistory.map((day) => day.id)).toEqual([1]);
  });

  for (const scenario of ['synced', 'pending', 'storage unavailable'] as const) {
    it(`handles a newer server set in an active workout with ${scenario} local state`, async () => {
      const app = TestBed.createComponent(AppComponent).componentInstance;
      const workout = { id: 151, client_id: 'active', sync_revision: 7, name: 'Full Body A',
        started_at: '2026-10-14T20:18:26Z', completed_at: null, workout_exercises: [] };
      const draft = app['workoutToDraft'](workout);
      app['currentDraft'] = draft;
      app['serverWorkouts'] = [{ ...workout, sync_revision: 8, workout_exercises: [{ id: 1,
        exercise: { id: 1, name: 'Hip thrust' }, notes: '',
        sets: [{ id: 1, set_number: 1, weight: '2.25', weight_unit: 'plate', reps: 8 }] }] }];
      const cache = spyOn(app.offline, 'cache').and.resolveTo();
      const pending = spyOn(app.offline, 'getPending');
      if (scenario === 'storage unavailable') pending.and.rejectWith(new Error('Storage unavailable'));
      else pending.and.resolveTo(scenario === 'pending'
        ? [{ id: 'active', kind: 'workout', payload: draft, createdAt: 1 }] : []);
      await app['applyLocalState']();
      if (scenario === 'synced') {
        expect(app.activeWorkout()!.workout_exercises[0].exercise.name).toBe('Hip thrust');
        expect(app.activeWorkout()!.workout_exercises[0].sets[0].weight).toBe(2.25);
        expect(app['currentDraft']!.revision).toBe(8);
        expect(cache).toHaveBeenCalledWith('activeDraft', app['currentDraft']);
      } else {
        expect(app.activeWorkout()!.workout_exercises).toEqual([]);
        expect(app['currentDraft']!.revision).toBe(7);
        expect(cache).not.toHaveBeenCalled();
      }
    });
  }

  it('shows a similarly named historical exercise beneath a current option', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    app.activeWorkout.set({ id: 'current', client_id: 'current', name: 'Upper B',
      started_at: '2026-09-24T12:00:00Z', completed_at: null, workout_exercises: [] });
    app.workouts.set([{ id: 1, name: 'Upper A', started_at: '2026-09-17T12:00:00Z',
      completed_at: '2026-09-17T13:00:00Z', workout_exercises: [{ id: 2,
        exercise: { id: 3, name: 'Single arm lateral raise' }, notes: 'Good form',
        sets: [{ id: 4, set_number: 1, weight: 10, weight_unit: 'lb', reps: 7 }] }] }]);
    const row = app.workoutRows(app.activeWorkout()!).find((item) => item.family === 'shoulder')!;
    expect(row.options).toContain('Single arm lateral raise');
    expect(app.historyForExerciseName(app.entryFor(row).name, app.activeWorkout()!, 1)[0].exercise.exercise.name).toBe('Single arm lateral raise');
  });

  it('updates the history and autofills the latest note when an exercise variation is selected', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    const day = (id: number, date: string, name: string, weight: number) => ({
      id, name: 'Upper B', started_at: date, completed_at: date,
      workout_exercises: [{ id, exercise: { id, name }, notes: `Note ${id}`,
        sets: [{ id, set_number: 1, weight, weight_unit: 'lb', reps: 7 }] }],
    });
    app.activeTab.set('workout');
    app.activeWorkout.set({ id: 10, name: 'Upper B', started_at: '2026-09-24T12:00:00Z',
      completed_at: null, workout_exercises: [] });
    app.workouts.set([day(4, '2026-09-20T12:00:00Z', 'Arsenal chest fly', 15), day(3, '2026-09-23T12:00:00Z', 'Pec deck', 50),
      day(2, '2026-09-22T12:00:00Z', 'Arsenal chest fly', 25),
      day(1, '2026-09-21T12:00:00Z', 'Arsenal chest fly', 20)]);
    app.pickWorkoutMuscle('chest');
    fixture.detectChanges();
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.training-row')];
    const flyRow = rows.find((row) => row.querySelector('.training-group')?.textContent === 'Chest fly')!;
    const select = flyRow.querySelector<HTMLSelectElement>('.training-select select')!;
    const notes = flyRow.querySelector<HTMLTextAreaElement>('.training-notes textarea')!;
    await Promise.resolve();
    expect(notes.value).toBe('Note 3');
    expect(flyRow.querySelector<HTMLDetailsElement>('.training-previous')?.open).toBeTrue();
    expect(flyRow.querySelector('.training-previous')?.textContent).toContain('50 lb');
    expect(flyRow.querySelector('.training-previous')?.textContent).not.toContain('25 lb');
    expect(flyRow.querySelector('.training-previous button')).toBeNull();

    select.value = 'Arsenal chest fly';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await Promise.resolve();
    expect(notes.value).toBe('Note 2');
    expect(flyRow.querySelector('.training-previous')?.textContent).toContain('25 lb');
    expect(flyRow.querySelector('.training-previous')?.textContent).not.toContain('50 lb');
    expect([...flyRow.querySelectorAll('.training-past small')].map((note) => note.textContent)).toEqual([
      'Exercise note: Note 2', 'Exercise note: Note 1', 'Exercise note: Note 4',
    ]);
    const historyToggle = flyRow.querySelector<HTMLButtonElement>('.training-previous button')!;
    expect(historyToggle.textContent).toContain('Show last only');
    historyToggle.click();
    fixture.detectChanges();
    expect(flyRow.querySelectorAll('.training-past').length).toBe(1);
  });

  it('opens exercises from both maps and the overview, and saves or clears autofilled notes', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    spyOn(app, 'ngOnInit').and.stub();
    spyOn(app.offline, 'cache').and.resolveTo();
    spyOn(app.offline, 'getPending').and.resolveTo([]);
    spyOn(app.offline, 'enqueue').and.resolveTo('saved');
    const note = '  Seat 4\nLower the pad one notch.  ';
    const previous = { id: 1, name: 'Full Body A', started_at: '2026-10-03T12:00:00Z', completed_at: '2026-10-03T13:00:00Z',
      workout_exercises: [{ id: 2, exercise: { id: 3, name: 'Pec deck' }, notes: note,
        sets: [{ id: 4, set_number: 1, weight: 40, weight_unit: 'lb', reps: 8 }] }] };
    app.workouts.set([previous]);
    app.activeTab.set('workout');
    app.activeWorkout.set({ id: 10, name: 'Full Body A', started_at: '2026-10-06T12:00:00Z', completed_at: null, workout_exercises: [] });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const overviewChest = () => [...root.querySelectorAll<HTMLButtonElement>('.workout-overview-row')]
      .find((button) => button.querySelector('span')?.textContent === 'Chest')!;
    expect(overviewChest().querySelector('b')?.textContent).toBe('0');
    const front = root.querySelector('.workout-body-card svg[aria-label="front body muscle map"]')!;
    const back = root.querySelector('.workout-body-card svg[aria-label="back body muscle map"]')!;
    front.querySelector('g[aria-label^="Chest:"]')!.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(root.querySelector('#workout-muscle-heading')?.textContent).toBe('Chest');
    expect(root.querySelectorAll('.training-row').length).toBe(1);
    expect(root.querySelector('.workout-timer')).toBeTruthy();
    root.querySelector<HTMLButtonElement>('.workout-back')!.click();
    fixture.detectChanges();
    back.querySelector('g[aria-label^="Glutes:"]')!.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(root.querySelector('#workout-muscle-heading')?.textContent).toBe('Glutes');
    root.querySelector<HTMLButtonElement>('.workout-back')!.click();
    fixture.detectChanges();
    overviewChest().click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(root.querySelector<HTMLTextAreaElement>('.training-notes textarea')!.value).toBe(note);

    const row = app.selectedWorkoutRows()[0];
    app.entryFor(row).reps = 9;
    await app.saveWorkoutRowSet(row);
    fixture.detectChanges();
    expect(app.activeWorkout()!.workout_exercises[0].notes).toBe(note);
    expect(root.querySelector('.workout-timer span')?.textContent).toBe('Since last set');
    root.querySelector<HTMLButtonElement>('.training-clear-note')!.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(root.querySelector<HTMLTextAreaElement>('.training-notes textarea')!.value).toBe('');
    await app.saveWorkoutRowDetails(app.selectedWorkoutRows()[0]);
    expect(app.activeWorkout()!.workout_exercises[0].notes).toBe('');
    root.querySelector<HTMLButtonElement>('.workout-back')!.click();
    fixture.detectChanges();
    expect(overviewChest().querySelector('b')?.textContent).toBe('1');
  });

  it('combines selected logged foods into one reusable recipe without changing today', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const today = app.today();
    today.food_logs = [
      { id: 1, name_snapshot: 'Oats', meal_type: 'breakfast', serving_quantity: 1,
        serving_description_snapshot: 'cup', calories_snapshot: 150, protein_snapshot: 5,
        carbs_snapshot: 27, fat_snapshot: 3, sugar_snapshot: 1, added_sugar_snapshot: 0,
        nutrition_source: 'manual', label_photo_url: null, logged_at: new Date().toISOString() },
      { id: 2, name_snapshot: 'Milk', meal_type: 'breakfast', serving_quantity: 1.5,
        serving_description_snapshot: 'cup', calories_snapshot: 180, protein_snapshot: 12,
        carbs_snapshot: 18, fat_snapshot: 7, sugar_snapshot: 18, added_sugar_snapshot: null,
        nutrition_source: 'manual', label_photo_url: null, logged_at: new Date().toISOString() },
    ];
    app.today.set({ ...today });
    app.toggleRecipeLog(1);
    app.toggleRecipeLog(2);
    app.saveSelectedFoodAsMeal();
    expect(app.savedMealForm.calories).toBe(330);
    expect(app.savedMealForm.protein).toBe(17);
    expect(app.savedMealForm.sugar).toBe(19);
    expect(app.savedMealForm.added_sugar).toBeNull();
    expect(app.savedMealForm.components).toEqual([{ name: 'Oats', servings: 1 }, { name: 'Milk', servings: 1.5 }]);
    expect(app.today().food_logs.length).toBe(2);
  });

  it('compares recent and prior morning-weight averages with the chosen target', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const morning = (daysAgo: number) => {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      date.setHours(8, 0, 0, 0);
      return date.toISOString();
    };
    app.weightEntries.set([
      { id: 1, weight: 180.5, unit: 'lb', recorded_at: morning(0), notes: '' },
      { id: 2, weight: 180.5, unit: 'lb', recorded_at: morning(2), notes: '' },
      { id: 5, weight: 180.5, unit: 'lb', recorded_at: morning(4), notes: '' },
      { id: 3, weight: 180, unit: 'lb', recorded_at: morning(8), notes: '' },
      { id: 4, weight: 180, unit: 'lb', recorded_at: morning(10), notes: '' },
      { id: 6, weight: 180, unit: 'lb', recorded_at: morning(12), notes: '' },
    ]);
    expect(app.weightTrend.change).toBeCloseTo(0.5, 2);
    expect(app.weightTrendStatus).toContain('Near');
  });

  it('opens a logged food for editing with its original per-serving values', () => {
    const app = TestBed.createComponent(AppComponent).componentInstance;
    app.openFoodLog({ id: 7, name_snapshot: 'Cereal', meal_type: 'breakfast', serving_quantity: 2,
      serving_description_snapshot: '1 bowl', calories_snapshot: 320, protein_snapshot: 8,
      carbs_snapshot: 60, fat_snapshot: 4, sugar_snapshot: 24, added_sugar_snapshot: 18,
      per_serving: { calories: 160, protein: 4, carbohydrates: 30, fat: 2, sugar: 12, added_sugar: 9 },
      nutrition_source: 'barcode', label_photo_url: null, logged_at: new Date().toISOString() });
    app.editFoodLog();
    expect(app.activeSheet()).toBe('food');
    expect(app.foodServings).toBe(2);
    expect(app.foodForm.added_sugar).toBe(9);
    expect(app.foodTotals.added_sugar).toBe(18);
    app.foodServings = 3;
    expect(app.foodTotals.calories).toBe(480);
  });
});
