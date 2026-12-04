// -------------------------------------
// Warten in Abläufen
// -------------------------------------

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Warten, das sich vorzeitig beenden lässt (Klick auf "Ich höre etwas", Abbruch): await waiter.wait(1000); waiter.wake()
export function createWaiter() {
    let wake = null;
    return {
        wait: ms => new Promise(resolve => {
            const finish = () => { clearTimeout(timer); wake = null; resolve(); };
            const timer = setTimeout(finish, ms);
            wake = finish;
        }),
        wake() { if (wake) wake(); }
    };
}
