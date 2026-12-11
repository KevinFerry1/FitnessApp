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
  readonly showViewSwitch = input(true);
  readonly framing = input<'full' | 'upper' | 'lower'>('full');
  readonly viewBox = computed(() => ({
    full: '0 0 240 520',
    upper: '12 5 216 232',
    lower: '61 145 118 307',
  })[this.framing()]);
  readonly selectMuscle = output<MuscleId>();
  readonly regions = computed(() => {
    const regions = this.view() === 'front' ? FRONT_REGIONS : BACK_REGIONS;
    return regions.flatMap((region) => {
      const group = this.groups().find((item) => item.id === region.muscle);
      return group ? [{ ...region, group }] : [];
    });
  });
}
