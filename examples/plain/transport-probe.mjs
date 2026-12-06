// Browser-only verification entry; bundled against the installed picker tarball.
import {createDoraVehicleCatalogAdapter} from '@dora-com-mx/vehicle-picker/adapters/dora';

import {mountVehiclePicker} from '@dora-com-mx/vehicle-picker/compat/web';

// Both requests stay pending until the test destroys A and releases B.
window.probeSharedTeardown = async () => {
  const requests = [];
  const adapter = createDoraVehicleCatalogAdapter({fetch: (_url, {signal}) => new Promise((resolve,reject) => {
    requests.push({signal, resolve});
    signal.addEventListener('abort', () => reject(signal.reason), {once:true});
  })});
  const forms = ['a','b'].map(() => document.body.appendChild(document.createElement('form')));
  const mounts = forms.map(form => mountVehiclePicker(form, {adapter}));
  const row = {year:2020, make:'Example', model:'Comet', trim:'', label:'2020 Example Comet', source:'dora_catalog'};
  try {
    const pending = mounts.map((mount,i) => mount.hydrate({id:`demo-${i}`,year:row.year,make:row.make,model:row.model}));
    const [a,b] = requests;
    mounts[0].destroy();
    b.resolve(Response.json({...row,id:'demo-1'}));
    const [first,second] = await Promise.all(pending);
    return [a.signal.aborted,b.signal.aborted,first?.id ?? null,second?.id ?? null,
      mounts[1].element.selection?.id ?? null,new FormData(forms[1]).get('vehicle_catalog_id')];
  } finally {
    mounts.forEach(mount => mount.destroy());
    forms.forEach(form => form.remove());
  }
};

window.probeCatalog = async () => {
  const adapter = createDoraVehicleCatalogAdapter();
  const {items: [{id, year, make, model}]} = await adapter.search('Comet', {limit: 5});
  return adapter.resolve({id, year, make, model}, {});
};
