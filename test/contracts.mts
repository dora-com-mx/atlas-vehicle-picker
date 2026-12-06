import {createVehiclePickerStateMachine, type VehicleCatalogAdapter, type VehicleIdentity} from '@dora-com-mx/vehicle-picker/core';
import {parseVehicleIdentity} from '@dora-com-mx/vehicle-picker/schemas';
import {createDoraVehicleCatalogAdapter} from '@dora-com-mx/vehicle-picker/adapters/dora';
import {registerDoraVehiclePicker} from '@dora-com-mx/vehicle-picker/element';
import {mountVehiclePicker} from '@dora-com-mx/vehicle-picker/compat/web';
import {DoraVehiclePicker, type DoraVehiclePickerProps} from '@dora-com-mx/vehicle-picker/react';
import {createElement} from 'react';
const adapter: VehicleCatalogAdapter = createDoraVehicleCatalogAdapter();
const identity: VehicleIdentity = parseVehicleIdentity({});
const state = createVehiclePickerStateMachine();
state.beginHydration(identity);
const element = new (registerDoraVehiclePicker())();
element.adapter = adapter;
const legacy = mountVehiclePicker(document.body,{adapter});
void legacy.hydrate(identity);
const props: DoraVehiclePickerProps = {adapter, required:true,onSelected({vehicle,value,version}) {
  const v: 1 = version; const trim: string = vehicle.trim; const id: string = value.id;
}};
createElement(DoraVehiclePicker,props);
// @ts-expect-error Display text alone is not an authoritative identity.
state.beginHydration('Comet');
