import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MapInfoWindow, MapMarker } from '@angular/google-maps';

@Component({
    selector: 'app-contact',
    templateUrl: './contact.component.html',
    styleUrls: ['./contact.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class ContactComponent {
  center: google.maps.LatLngLiteral = {lat: 51.214227, lng: 3.231609};
  zoom = 15;
  options: google.maps.MapOptions = {
    // Hide businesses (other hotels, restaurants, shops) so the map doesn't point guests elsewhere;
    // sights such as museums and city gates stay visible.
    styles: [{featureType: 'poi.business', stylers: [{visibility: 'off'}]}]
  };

  private _marker?: MapMarker;
  private _infoWindow?: MapInfoWindow;

  // The marker and the info window initialise during the first render (before view queries resolve)
  // and in either order; label the pin once both exist, without moving focus into the map.
  markerReady(marker: MapMarker): void {
    this._marker = marker;
    this.showLabel();
  }

  infoWindowReady(infoWindow: MapInfoWindow): void {
    this._infoWindow = infoWindow;
    this.showLabel();
  }

  showLabel(): void {
    if (this._marker && this._infoWindow) {
      this._infoWindow.open(this._marker, false);
    }
  }
}
