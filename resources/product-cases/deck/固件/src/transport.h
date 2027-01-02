#include <Arduino.h>
#include <USB.h>
#include <USBCDC.h>
#include <USBHID.h>
#include <BLEDevice.h>
#include <esp_gap_ble_api.h>
#include <BLEHIDDevice.h>
#include <BLE2902.h>
#include <BLESecurity.h>
#include <Wire.h>
#include <Preferences.h>
#include <esp_sleep.h>
#include "core.h"

USBCDC port;
USBHID hid;
uint8_t descriptor[]={
 TUD_HID_REPORT_DESC_KEYBOARD(HID_REPORT_ID(1)),
 TUD_HID_REPORT_DESC_CONSUMER(HID_REPORT_ID(2)),
 TUD_HID_REPORT_DESC_MOUSE(HID_REPORT_ID(3))
};
struct Interface:USBHIDDevice {
 Interface(){hid.addDevice(this,sizeof(descriptor));}
 uint16_t _onGetDescriptor(uint8_t *dst) override{memcpy(dst,descriptor,sizeof(descriptor));return sizeof(descriptor);}
} iface;
BLEHIDDevice *ble=nullptr;
BLECharacteristic *reports[4]={};
BLE2902 *notifyFlag[4]={};
volatile bool connected=false,advertise=false;
volatile uint32_t epoch=0;
struct Events:BLEServerCallbacks{
 void onConnect(BLEServer*)override{connected=true;epoch++;}
 void onDisconnect(BLEServer*)override{connected=false;advertise=true;epoch++;}
} events;
void startRadio(bool resetPairing){
 BLEDevice::init("MakerDeck Mini");
 if(resetPairing){
  int n=esp_ble_get_bond_device_num();
  if(n>0&&n<=32){
   esp_ble_bond_dev_t devices[32];
   if(esp_ble_get_bond_device_list(&n,devices)==ESP_OK)
    for(int i=0;i<n;i++)esp_ble_remove_bond_device(devices[i].bd_addr);
   delay(200);
  }
 }
 BLEDevice::setEncryptionLevel(ESP_BLE_SEC_ENCRYPT);
 auto *server=BLEDevice::createServer();server->setCallbacks(&events);
 ble=new BLEHIDDevice(server);
 for(int i=1;i<=3;i++){
  reports[i]=ble->inputReport(i);
  notifyFlag[i]=(BLE2902*)reports[i]->getDescriptorByUUID(BLEUUID((uint16_t)0x2902));
 }
 ble->outputReport(1);
 ble->manufacturer()->setValue("MakerDeck");
 ble->hidInfo(0,2);
 BLESecurity sec;sec.setAuthenticationMode(ESP_LE_AUTH_BOND);
 sec.setCapability(ESP_IO_CAP_NONE);
 sec.setInitEncryptionKey(ESP_BLE_ENC_KEY_MASK|ESP_BLE_ID_KEY_MASK);
 ble->reportMap(descriptor,sizeof(descriptor));ble->startServices();
 auto *ad=server->getAdvertising();ad->setAppearance(0x03c1);
 ad->addServiceUUID(ble->hidService()->getUUID());ad->setScanResponse(true);ad->start();
}
bool subscribed(int id){return connected&&notifyFlag[id]&&notifyFlag[id]->getNotifications();}
bool transmit(uint8_t link,Step s){
 uint8_t buf[8]={};size_t len=0;
 switch(s.type){
  case KEY:len=8;buf[0]=s.mod;buf[2]=s.code;break;
  case MEDIA:len=2;buf[0]=s.code;buf[1]=s.code>>8;break;
  case WHEEL:len=5;buf[3]=s.code;break;
  default:return false;
 }
  if(link==1){
  if(!hid.ready())return false;
  // A timed-out completion can still reach the host. Never replay the press.
  bool ok=hid.SendReport(s.type,buf,len,15);
  return ok||s.code!=0;
 }
 if(link!=2||!subscribed(s.type))return false;
 reports[s.type]->setValue(buf,len);reports[s.type]->notify();return connected;
}
void startUSB(){
 pinMode(21,OUTPUT);digitalWrite(21,LOW);
 USB.productName("MakerDeck Mini");USB.usbPower(500);
 port.enableReboot(false);port.begin(115200);hid.begin();USB.begin();
}
