import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { BACK_REGIONS, FRONT_REGIONS } from './muscle-body';
import { MuscleId, VolumeStatus } from './muscle-volume';

interface MapGroup {
  id: MuscleId | 'unassigned';
  label: string;
  count: number;
  status?: VolumeStatus;
  statusLabel?: string;
}

@Component({
  selector: 'app-muscle-map',
  templateUrl: './muscle-map.component.html',
  styleUrl: './muscle-map.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MuscleMapComponent {
  readonly groups = input.required<MapGroup[]>();
  readonly selected = input<MuscleId | 'unassigned' | null>(null);
  readonly view = model<'front' | 'back'>('front');
  readonly selectMuscle = output<MuscleId>();
  readonly regions = computed(() => this.view() === 'front' ? FRONT_REGIONS : BACK_REGIONS);

  groupFor(id: MuscleId): MapGroup {
    return this.groups().find((group) => group.id === id)!;
  }
}
