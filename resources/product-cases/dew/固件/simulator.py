"""Interactive Windows host for the Dew Air firmware. Python 3 with Tk."""
from pathlib import Path
from datetime import datetime
from calendar import timegm
from struct import unpack
import subprocess
import tkinter as tk
from tkinter import ttk


class Device:
    def __init__(self):
        self.process = subprocess.Popen(
            [str(Path(__file__).parent / 'sim' / 'DewAir.exe')],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW)
        self.temp, self.rh, self.mv = 24, 48, 3870
        self.charge = self.fault = False
        self.keys, self.top = 255, 1
        self.epoch = timegm(datetime.now().timetuple())

    def step(self, ms=56, invalid=-1):
        args = (ms, self.epoch, self.temp, self.rh, self.mv, int(self.charge),
                int(self.fault), invalid, self.keys, self.top)
        self.epoch = 0
        self.process.stdin.write((' '.join(map(str, args)) + '\n').encode())
        self.process.stdin.flush()
        self.state = unpack('<12i', self.process.stdout.read(48))
        self.screen = self.process.stdout.read(12000)
        return self.state

    def close(self):
        self.process.stdin.close()
        self.process.wait(timeout=3)


def run():
    root = tk.Tk()
    root.title('晨露 Air  ·  固件交互仿真')
    root.configure(bg='#eef1ef')
    root.resizable(False, False)
    device = Device()
    panel = ttk.Frame(root, padding=18)
    panel.pack()
    screen = tk.Label(panel, bg='#283535', padx=6, pady=6)
    screen.grid(row=1, column=0, columnspan=4, pady=10)
    status = ttk.Label(panel, font=('Microsoft YaHei UI', 11))
    status.grid(row=3, column=0, columnspan=4, pady=10)
    pixels = [b''.join(b'\xc9\xd0\xc1' if b & (1 << bit) else b'\x1c\x29\x28'
                      for bit in range(8)) for b in range(256)]

    def press(key):
        if key:
            device.keys &= ~key
        else:
            device.top = 0
        device.step(56)

    def release(event):
        if device.keys == 255 and device.top == 1:
            return
        device.keys, device.top = 255, 1
        device.step(56)

    root.bind_all('<ButtonRelease-1>', release, add='+')
    for idx, label in enumerate(['贪睡   ·   按住两秒停止', '设置', '＋', '－']):
        button = ttk.Button(panel, text=label)
        button.grid(row=0 if idx == 0 else 2, column=max(idx-1, 0),
                    columnspan=4 if idx == 0 else 1, sticky='ew', padx=5)
        button.bind('<ButtonPress-1>', lambda e, k=(0,1,2,4)[idx]: press(k))

    for idx, (title, attr, low, high) in enumerate([
            ('温度  ℃', 'temp', 0, 50), ('湿度  %', 'rh', 10, 90),
            ('电池  mV', 'mv', 3100, 4200)]):
        ttk.Label(panel, text=title).grid(row=4+idx, column=0, sticky='w')
        slider = tk.Scale(panel, from_=low, to=high, orient='horizontal',
                          length=320, highlightthickness=0,
                          command=lambda x, a=attr: setattr(device, a, int(x)))
        slider.set(getattr(device, attr))
        slider.grid(row=4+idx, column=1, columnspan=2, sticky='ew')
    switches = []
    for idx, (label, attr) in enumerate([('正在充电','charge'), ('传感器故障','fault')]):
        value = tk.BooleanVar(value=False)
        switches.append(value)
        ttk.Checkbutton(panel, text=label, variable=value, command=lambda a=attr, v=value:
                        setattr(device, a, v.get())).grid(row=7,column=idx,pady=12)
    ttk.Button(panel, text='时钟失效', command=lambda: device.step(600,1)).grid(row=7,column=2)
    for idx, seconds in enumerate([10,60,300]):
        ttk.Button(panel, text=f'快进 {seconds} 秒',
                   command=lambda s=seconds: device.step(1000*s)).grid(row=8,column=idx,sticky='ew')
    ttk.Label(panel, text='设置逐项切换，＋／－调整。每 10 秒采样，整分钟更新。').grid(
        row=9, column=0, columnspan=4, pady=(12,0))
    for column in range(3):
        panel.columnconfigure(column, weight=1, uniform="controls")
    previous = None

    def update():
        nonlocal previous
        ringing, snoozed, edit, pwm, _, valid, *rest = device.step()
        if previous != device.screen:
            data = b'P6\n400 240\n255\n' + b''.join(pixels[b] for b in device.screen)
            screen.image = tk.PhotoImage(data=data, format='PPM').zoom(2)
            screen.configure(image=screen.image)
            previous = device.screen
        message = '时钟失效，请设置时间' if not valid else '正常运行'
        if ringing >= 0:
            message = f'闹钟 {ringing+1}   ·   蜂鸣驱动 {pwm}/128'
        elif snoozed >= 0:
            message = f'闹钟 {snoozed+1}   ·   贪睡中'
        elif edit >= 0:
            message = f'设置中   ·   第 {edit+1} 项 / 共 11 项'
        status.configure(text=message)
        root.after(56, update)

    try:
        update()
        root.mainloop()
    finally:
        device.close()


if __name__ == '__main__':
    run()
