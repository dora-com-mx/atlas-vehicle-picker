import React from 'react';
import {createRoot} from 'react-dom/client';
import {DoraVehiclePicker} from '@dora-com-mx/vehicle-picker/react';
const status = document.createElement('output');
status.id = 'selected'; document.querySelector('#root').after(status);
createRoot(document.querySelector('#root')).render(React.createElement(DoraVehiclePicker,{
  adapter:catalog, name:'vehicle', required:true,
  onSelected: detail => {status.value=detail.value.id;},
  onCleared: () => {status.value='';}, onQueryChange: () => {status.value='';}
}));
import {catalog} from './catalog.mjs';
const form = document.querySelector('form');
form.addEventListener('submit',event => {
  event.preventDefault();
  document.querySelector('#submitted').value = new FormData(form).get('vehicle') ?? '';
});
