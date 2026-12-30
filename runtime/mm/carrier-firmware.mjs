import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {firmwareHeaders,UNIT_SWITCH_HEADER} from "./cross-domain.mjs";

export function emitCarrierFirmware(work,spec,{board="adafruit_qtpy_esp32c3",platform="espressif32"}={}){
  const [host,sensor,screen]=spec.ports;
  const pins=[{signal:"i2c-sda",gpio:host.sda,net:"SDA"},{signal:"i2c-scl",gpio:host.scl,net:"SCL"}];
  if(spec.key)pins.push({signal:"unit-toggle",gpio:spec.key.gpio,net:spec.key.net??"BTN_OUT"});
  const root=join(work,"firmware");
  for(const dir of ["src","include"])mkdirSync(join(root,dir),{recursive:true});
  const save=(file,value)=>writeFileSync(join(root,file),value);
  save("platformio.ini",`[env:thermometer]
platform = ${platform}
board = ${board}
framework = arduino
monitor_speed = 115200
lib_deps =
  adafruit/Adafruit SHT31 Library@2.2.2
${screen?"  adafruit/Adafruit SSD1306@2.5.18":""}
`);
  save("include/unit_switch.h",UNIT_SWITCH_HEADER);
  save("include/climate_mapping.h",firmwareHeaders(pins)+
    "#define SENSOR_ADDR 0x"+sensor.address.toString(16)+"\n"+
    (screen?"#define DISPLAY_ADDR 0x"+screen.address.toString(16)+"\n":""));
  save("src/main.cpp",`#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_SHT31.h>
#include "climate_mapping.h"
#include "unit_switch.h"
#ifdef DISPLAY_ADDR
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128,64,&Wire,-1);
bool displayReady;
#endif
Adafruit_SHT31 sensor;
auto unit = mm::TemperatureUnit::Celsius;
bool ready;
uint32_t lastSample;
bool refresh = true;

void setup(){
  Serial.begin(115200);
  Wire.begin(MM_PIN_I2C_SDA,MM_PIN_I2C_SCL);
#ifdef MM_PIN_UNIT_TOGGLE
  pinMode(MM_PIN_UNIT_TOGGLE,INPUT_PULLUP);
#endif
#ifdef DISPLAY_ADDR
  displayReady = display.begin(SSD1306_SWITCHCAPVCC, DISPLAY_ADDR, false, false);
  if (!displayReady) Serial.println("OLED init failed");
#endif
}

void loop(){
  const auto now=millis();
#ifdef MM_PIN_UNIT_TOGGLE
  static bool last=false,stable=false;
  static uint32_t changed=0;
  const bool pressed=digitalRead(MM_PIN_UNIT_TOGGLE)==LOW;
  if(pressed!=last){last=pressed;changed=now;}
  if(pressed!=stable && now-changed>=35){
    stable=pressed;
    unit=mm::nextUnit(unit,pressed);
    if(pressed) refresh=true;
  }
#endif
  delay(5);
  if(!refresh && now-lastSample<1000) return;
  refresh=false;
  lastSample=now;
  if(!ready) ready=sensor.begin(SENSOR_ADDR);
  float t,rh;
  ready=ready && sensor.readBoth(&t,&rh);
  char line[48];
  if(ready) snprintf(line,sizeof(line),"%.1f %c\\n%.1f %%RH",mm::displayTemperature(t,unit),
                      unit==mm::TemperatureUnit::Celsius?'C':'F',rh);
  else snprintf(line,sizeof(line),"SHT30 ERR");
  Serial.println(line);
#ifdef DISPLAY_ADDR
  if(displayReady){
    display.clearDisplay();
    display.setTextSize(2);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0,8);
    display.print(line);
    display.display();
  }
#endif
}
`);
  const state={generated:true,board,platform,pins,compile:"not_run",flash:"not_run",hardwareTest:"not_run"};
  save("status.json",JSON.stringify(state,null,2));
  return state;
}
