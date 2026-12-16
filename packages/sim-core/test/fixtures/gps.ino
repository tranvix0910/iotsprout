// GPS: read a NEO-6M's NMEA sentences on Serial (GPS TX to the board's RX, pin 0) and print
// the position from each $GPGGA sentence whose checksum is right.
char line[100];
byte len = 0;

// Field n (0 = sentence name) of a comma-separated sentence, copied into out.
void field(const char *s, int n, char *out, int size) {
  while (n > 0 && *s) {
    if (*s++ == ',') n--;
  }
  int i = 0;
  while (*s && *s != ',' && *s != '*' && i < size - 1) out[i++] = *s++;
  out[i] = 0;
}

bool checksumOk(const char *s) {
  byte x = 0;
  for (s++; *s && *s != '*'; s++) x ^= *s;
  return *s == '*' && strtol(s + 1, NULL, 16) == x;
}

// ddmm.mmmmm and N/S (or dddmm.mmmmm and E/W) to signed decimal degrees.
float toDegrees(const char *value, const char *hemisphere) {
  float v = atof(value);
  int d = int(v / 100);
  float deg = d + (v - d * 100) / 60;
  return (hemisphere[0] == 'S' || hemisphere[0] == 'W') ? -deg : deg;
}

void handle(const char *s) {
  if (strncmp(s, "$GPGGA", 6) != 0 || !checksumOk(s)) return;
  char time[12], lat[14], ns[2], lon[14], ew[2], quality[2], sats[4], alt[10];
  field(s, 1, time, sizeof time);
  field(s, 2, lat, sizeof lat);
  field(s, 3, ns, sizeof ns);
  field(s, 4, lon, sizeof lon);
  field(s, 5, ew, sizeof ew);
  field(s, 6, quality, sizeof quality);
  field(s, 7, sats, sizeof sats);
  field(s, 9, alt, sizeof alt);
  if (quality[0] == '0') {
    Serial.println("No fix");
    return;
  }
  Serial.print("Lat: ");
  Serial.print(toDegrees(lat, ns), 5);
  Serial.print(" Lon: ");
  Serial.print(toDegrees(lon, ew), 5);
  Serial.print(" Alt: ");
  Serial.print(alt);
  Serial.print(" m Sats: ");
  Serial.print(atoi(sats));
  Serial.print(" UTC: ");
  Serial.println(time);
}

void setup() {
  Serial.begin(9600);
  Serial.println("Waiting for GPS");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      line[len] = 0;
      handle(line);
      len = 0;
    } else if (c != '\r' && len < sizeof line - 1) {
      line[len++] = c;
    }
  }
}
