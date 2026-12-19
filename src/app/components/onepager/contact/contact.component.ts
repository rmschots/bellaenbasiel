import { ChangeDetectionStrategy, Component, ViewChild } from '@angular/core';
import { MapInfoWindow, MapMarker } from '@angular/google-maps';

@Component({
    selector: 'app-contact',
    templateUrl: './contact.component.html',
    styleUrls: ['./contact.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class ContactComponent {
  @ViewChild(MapInfoWindow) infoWindow?: MapInfoWindow;

  center: google.maps.LatLngLiteral = {lat: 51.214227, lng: 3.231609};
  zoom = 15;
  options: google.maps.MapOptions = {
    // Hide businesses (other hotels, restaurants, shops) so the map doesn't point guests elsewhere;
    // sights such as museums and city gates stay visible.
    styles: [{featureType: 'poi.business', stylers: [{visibility: 'off'}]}]
  };

  // Label the pin as soon as it exists, without moving focus into the map.
  showLabel(marker: MapMarker): void {
    this.infoWindow?.open(marker, false);
  }
}
