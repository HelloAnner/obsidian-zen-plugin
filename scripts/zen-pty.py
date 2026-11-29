"""macOS PTY bridge. stdin/stdout carry bytes; fd 3 carries !HH (cols, rows)."""
import errno
import fcntl
import os
import pty
import pwd
import select
import signal
import struct
import sys
import termios


CHUNK = 32768
CONTROL = 3


def winsize(fd, cols, rows):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))


def pump(master, pid):
    for fd in (0, 1, CONTROL, master):
        os.set_blocking(fd, False)
    incoming = outgoing = control = b''
    eof = False
    while True:
        # At most one chunk per direction. Leave control readable even when both
        # data streams stall so a resize or parent disconnect is never starved.
        reads = [CONTROL]
        if not eof and not incoming:
            reads.append(0)
        if not eof and not outgoing:
            reads.append(master)
        writes = ([master] if incoming and not eof else []) + ([1] if outgoing else [])
        ready, writable, _ = select.select(reads, writes, [], 0.25)
        if CONTROL in ready:
            data = os.read(CONTROL, 4096)
            if not data:
                return
            control += data
            end = len(control) // 4 * 4
            if end and not eof:
                winsize(master, *struct.unpack('!HH', control[end-4:end]))
            control = control[end:]
        if 0 in ready:
            incoming = os.read(0, CHUNK)
            if not incoming:
                return
        if master in ready:
            try:
                outgoing = os.read(master, CHUNK)
            except OSError as exc:
                if exc.errno != errno.EIO:
                    raise
                outgoing = b''
            eof = not outgoing
        if master in writable and not eof:
            incoming = incoming[os.write(master, incoming):]
        if 1 in writable:
            outgoing = outgoing[os.write(1, outgoing):]
        # A background process can inherit the slave after its shell exits. Do
        # not wait for its EOF, but drain already-readable shell output first.
        if not outgoing and (eof or not (ready or writable)):
            exited, status = os.waitpid(pid, os.WNOHANG)
            if exited:
                return status


def main():
    cols, rows = map(int, sys.argv[1:])
    shell = os.environ.get('SHELL') or pwd.getpwuid(os.getuid()).pw_shell or '/bin/zsh'
    os.environ['TERM'] = 'xterm-256color'
    os.environ['COLORTERM'] = 'truecolor'
    os.set_inheritable(CONTROL, False)
    # Do not let an immediate fd 3 resize race the child's initial TIOCSWINSZ.
    ready, started = os.pipe()
    pid, master = pty.fork()
    if pid == 0:
        try:
            os.close(ready)
            winsize(0, cols, rows)
            os.close(started)
            signal.signal(signal.SIGPIPE, signal.SIG_DFL)
            os.execv(shell, ['-' + os.path.basename(shell), '-i'])
        except Exception as exc:
            os.write(2, ('Cannot start login shell: %s\n' % exc).encode())
            os._exit(127)

    status = None
    try:
        os.close(started)
        os.read(ready, 1)
        os.close(ready)
        status = pump(master, pid)
    except (BrokenPipeError, ConnectionResetError):
        pass  # Parent disconnected.
    finally:
        if status is None:
            # Job control puts the foreground command in its own process group.
            groups = {pid}
            try:
                groups.add(os.tcgetpgrp(master))
            except OSError:
                pass
            for group in groups:
                if group > 0 and group != os.getpgrp():
                    try:
                        os.killpg(group, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
            # The parent may disconnect before forkpty finishes creating the group.
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            status = os.waitpid(pid, 0)[1]
        os.close(master)
    return os.WEXITSTATUS(status) if os.WIFEXITED(status) else 128 + os.WTERMSIG(status)


if __name__ == '__main__':
    sys.exit(main())
