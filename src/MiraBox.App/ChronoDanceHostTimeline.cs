using System.Diagnostics;

namespace MiraBox.App;

internal sealed class ChronoDanceHostTimeline
{
    internal sealed record Anchor(string id, double at, double wall);
    internal sealed record Event(long sequence, string kind, double at, double wall);
    internal sealed record Snapshot(int request, Anchor epoch, double now, int era, Event[] events);

    readonly Func<(double At, double Wall)> read;
    readonly Anchor epoch;
    readonly List<Event> events = [];
    double lastRead;
    double anchorAt, anchorWall;
    int era;
    internal bool Paused { get; private set; }
    internal event Action? Changed;

    internal static (double At, double Wall) ReadClock()
    {
        var local = DateTimeOffset.Now;
        return (Stopwatch.GetTimestamp() * (1000d / Stopwatch.Frequency),
            local.ToUnixTimeMilliseconds() + local.Offset.TotalMilliseconds);
    }

    internal ChronoDanceHostTimeline(Func<(double At, double Wall)>? clock = null)
    {
        read = clock ?? ReadClock;
        (anchorAt, anchorWall) = read();
        lastRead = anchorAt;
        epoch = new(Guid.NewGuid().ToString("N"), anchorAt, anchorWall);
    }

    internal Snapshot SnapshotFor(int request, long cursor)
    {
        var now = Observe();
        var index = (int)Math.Clamp(cursor, 0, events.Count);
        return new(request, epoch, now, era, events.Skip(index).ToArray());
    }

    internal void Command(string kind)
    {
        if (kind is not ("play" or "pause" or "resume")) throw new ArgumentOutOfRangeException(nameof(kind));
        var now = Observe();
        if (kind == "pause" && Paused || kind == "resume" && !Paused) return;
        if (kind == "play" && events.LastOrDefault() is { kind: "play" } last && now - last.at < 250) return;
        Paused = kind == "pause";
        Append(kind, now, anchorWall + now - anchorAt);
    }

    internal void Resync()
    {
        var (at, wall) = read();
        Reanchor(at, wall);
    }

    double Observe()
    {
        var (at, wall) = read();
        if (at - lastRead >= 3000 || Math.Abs(wall - (anchorWall + at - anchorAt)) >= 250)
            Reanchor(at, wall);
        lastRead = at;
        return at;
    }

    void Reanchor(double at, double wall)
    {
        anchorAt = lastRead = at;
        anchorWall = wall;
        era++;
        Append("resync", at, wall);
    }

    void Append(string kind, double at, double wall)
    {
        events.Add(new(events.Count + 1L, kind, at, wall));
        Changed?.Invoke();
    }
}
