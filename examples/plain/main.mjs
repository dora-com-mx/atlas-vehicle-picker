import {registerDoraVehiclePicker} from '@dora-com-mx/vehicle-picker/element';
registerDoraVehiclePicker();
const picker = document.createElement('dora-vehicle-picker');
Object.assign(picker,{adapter:catalog,name:'vehicle',required:true});
document.querySelector('#root').append(picker);
import {catalog} from './catalog.mjs';
const form = document.querySelector('form');
form.addEventListener('submit',event => {
  event.preventDefault();
  document.querySelector('#submitted').value = new FormData(form).get('vehicle') ?? '';
});
