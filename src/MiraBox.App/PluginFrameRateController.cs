namespace MiraBox.App;

internal sealed class PluginFrameRateController
{
    static readonly int[] Rates = [10, 15, 20, 24, D92StaticOutput.MaxLiveFps];
    int index = Rates.Length - 1;
    int overloaded, stable;
    double lastChange = double.NegativeInfinity;
    internal int Current => Rates[index];

    internal int Observe(double now, double offered, double rendered, double written, double processingMs, double writeMs)
    {
        var demand = offered >= Current * .9;
        var congested = demand && (rendered < Current * .83 || written < Current * .83);
        overloaded = congested ? overloaded + 1 : 0;
        if (overloaded >= 2 && index > 0)
        {
            index--;
            Reset(now);
        }
        else if (index < Rates.Length - 1)
        {
            var next = Rates[index + 1];
            var headroom = processingMs < 800d / next && writeMs < 800d / next;
            var readyToProbe = offered >= next * .9 && rendered >= Current * .88 && written >= Current * .88 && headroom;
            stable = readyToProbe ? stable + 1 : 0;
            if (stable >= 4 && now - lastChange >= 12)
            {
                index++;
                Reset(now);
            }
        }
        return Current;
    }

    void Reset(double now)
    {
        overloaded = stable = 0;
        lastChange = now;
    }
}
