#include "../src/config.h"
#include "../src/display.h"
#include <assert.h>
int main(int argc,char** argv){
 Config a,b;defaults(a);assert(valid(a));b=a;b.seq++;b.crc=checksum(b);
 assert(selectBank(a,b)==1);b.p[0].a[0].steps[0].code^=1;assert(selectBank(a,b)==0);
 Config dead={};assert(selectBank(dead,dead)==-1);
 for(int i=0;i<10;i++){Config boot=a;assert(valid(boot));}
 if(argc>1){
  Config config;defaults(config);
  FILE* input=fopen(argv[1],"rb");assert(input);
  char line[700];int total=0;
  while(fgets(line,sizeof(line),input)){
   line[strcspn(line,"\r\n")]=0;
   if(!*line||*line=='#'||(unsigned char)*line==239)continue;
   assert(edit(config,line));total++;
  }
  fclose(input);assert(total==35);config.crc=checksum(config);assert(valid(config));
  assert(!memcmp(&config,&a,sizeof(a)));printf("PASS %d preset commands match firmware defaults\n",total);
 }
 puts("PASS defaults, CRC, interrupted update, fallback, 10 reloads");
 char good[]="SET 0 0 MACRO 1 1 6 4 0 150 1 1 25";
 assert(edit(a,good));char bad[]="SET 1 12 ERROR 1 0 2";assert(!edit(a,bad));
 char shortcmd[]="SET 0 0 A 1 0";assert(!edit(a,shortcmd));
 char maxcmd[600]="SET 0 1 TEST";for(int i=0;i<32;i++)strcat(maxcmd," 4 0 1");
 char too[600];strcpy(too,maxcmd);strcat(too," 1 0 4");
 assert(edit(a,maxcmd)&&!edit(a,too));
 char power[]="POWER 30 300 101 0";assert(!edit(a,power));
 puts("PASS config parser, incomplete commands, brightness cap, 32/33 boundary");
 for(int i=0;i<6;i++){
  Button k;k.init(true,0);assert(!k.update(true,50)&&!k.update(false,51)&&!k.update(false,57));
  assert(!k.update(true,60)&&!k.update(false,61)&&!k.update(true,62)&&!k.update(true,66));assert(k.update(true,67)==1);
 }
 Button k;k.init(false,0);k.update(true,0xfffffffe);assert(k.update(true,3)==1);
 Press p;p.tick(1,0);assert(p.tick(0,799)==0&&p.tick(0,800)==2&&p.tick(-1,801)==0);
 p.tick(1,1000);assert(p.tick(-1,1100)==1);
 Dial d;int count=0;int cw[]={1,0,2,3},ccw[]={2,0,1,3};
 for(int i=0;i<40;i++)count+=d.tick(cw[i%4]);assert(abs(count)==20);
 for(int i=0;i<40;i++)count+=d.tick(ccw[i%4]);assert(count==0);
 puts("PASS wake suppression on six keys, debounce, timer wrap, 800ms, +/-20 detents");
 Player pl;Step log[32];int n=0;
 auto send=[&](int link,Step s){assert(link==1);log[n++]=s;return true;};
 assert(!pl.push(0));pl.link=1;assert(pl.push(0));
 for(int i=0;i<200;i++)pl.tick(a.p[0],i,send);
 assert(!pl.n&&n==4&&log[0].code==6&&!log[1].code&&log[2].code==25&&!log[3].code);
 pl.push(0);pl.tick(a.p[0],300,send);pl.stop(send);assert(!pl.n&&!log[n-1].code);
 for(int i=0;i<16;i++)assert(pl.push(0));assert(!pl.push(0));
 auto fail=[](int,Step){return false;};
 pl.tick(a.p[0],400,fail);pl.tick(a.p[0],551,fail);assert(!pl.link&&!pl.n);
 puts("PASS macro order, key release, abort, full FIFO, send timeout");
 Power bat;for(int i=0;i<2;i++)bat.sample(3299,false);assert(bat.low==2);
 bat.sample(3300,false);assert(bat.critical==3);bat.sample(3450,true);assert(!bat.critical);
 bat.sample(0,false);assert(bat.fault);bat.sample(3900,false);assert(!bat.fault);
 Frame f={};f.brightness=100;f.colors[5][0]=255;uint8_t leds[36];pixels(f,leds,0);assert(leds[32]==255);
 f.warn=true;pixels(f,leds,0);assert(leds[32]==20);
 defaults(a);uint8_t img[1024];
 for(int i=0;i<3;i++){
  f.m=i;f.warn=false;f.link=1;f.level=4;
  for(int j=0;j<6;j++)strcpy(f.names[j],a.p[i].a[j].label);
  render(f,img);char name[24];sprintf(name,"oled%d.raw",i);FILE *fp=fopen(name,"wb");assert(fp);fwrite(img,1,1024,fp);fclose(fp);
 }
 f.off=true;render(f,img);for(auto v:img)assert(!v);
 puts("PASS low battery, invalid ADC recovery, LED mapping, dim, 3 screen buffers and off");
}
