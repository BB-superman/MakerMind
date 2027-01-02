// Feed the production loop with simulated external devices and read SPI output.
#define DEW_HOST
#include "../src/main.cpp"
#include <io.h>
#include <fcntl.h>

int main(){
  _setmode(_fileno(stdout),_O_BINARY);
  bool started=false;
  int duration,charging,broken,clockError;
  long long epoch;
  while(scanf("%d %lld %f %f %d %d %d %d %d %d",&duration,&epoch,
              &host::temperature,&host::humidity,&host::battery,&charging,
              &broken,&clockError,&host::keys,&host::top)==10){
    if(epoch>0)host::base=epoch-host::now/1000;
    if(charging)host::keys&=~16;
    host::fault=broken;
    if(clockError>=0)host::invalid=clockError;
    if(!started){
      setup();
      started=true;
    }
    for(int remaining=duration;remaining>0;remaining-=28){
      host::now+=min(28,remaining);
      loop();
    }
    int state[]={ringing,snoozed,edit,host::duty,humidityState,clockValid,
                 settings.alarm[0].mode,settings.alarm[1].mode,validCount,
                 int(std::count(good,good+6,true)),clockFields[3],clockFields[4]};
    fwrite(state,sizeof state,1,stdout);
    fwrite(host::lcd,sizeof host::lcd,1,stdout);
    fflush(stdout);
  }
}
