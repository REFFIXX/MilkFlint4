/* The air between the simulated radios of two virtual machines.
 *
 * mac80211_hwsim gives each frame its radios send to one program, this one, and
 * takes frames for its radios from it. This passes them on over standard input
 * and output, so that wifi.py can carry them to the radios of both machines and
 * decide how strong each one arrives.
 *
 *   air [n]   n: more radios to add first, for the phones
 *
 * A message is: length (2 bytes, of what follows), radio, signal in -dBm, rate,
 * reserved, frequency (2 bytes), and the frame. All little endian.
 */
#include <errno.h>
#include <linux/genetlink.h>
#include <linux/netlink.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

enum { REGISTER = 1, FRAME = 2, TX_INFO_FRAME = 3, NEW_RADIO = 4 };
enum { A_RECEIVER = 1, A_TRANSMITTER = 2, A_FRAME = 3, A_FLAGS = 4, A_RX_RATE = 5, A_SIGNAL = 6, A_TX_INFO = 7,
       A_COOKIE = 8, A_FREQ = 19 };
enum { NO_ACK = 2, STAT_ACK = 4 };
#define HEAD 8

static int sock;
static uint16_t family;
static char out[16384];

static void begin(uint16_t type, uint8_t cmd)
{
	struct nlmsghdr *n = (void *)out;
	struct genlmsghdr *g = NLMSG_DATA(n);

	memset(out, 0, NLMSG_LENGTH(GENL_HDRLEN));
	n->nlmsg_len = NLMSG_LENGTH(GENL_HDRLEN);
	n->nlmsg_type = type;
	n->nlmsg_flags = NLM_F_REQUEST;
	g->cmd = cmd;
	g->version = 1;
}

static void put(uint16_t type, const void *data, int len)
{
	struct nlmsghdr *n = (void *)out;
	struct nlattr *a = (void *)(out + NLMSG_ALIGN(n->nlmsg_len));

	a->nla_type = type;
	a->nla_len = NLA_HDRLEN + len;
	memcpy((char *)a + NLA_HDRLEN, data, len);
	n->nlmsg_len = NLMSG_ALIGN(n->nlmsg_len) + NLA_ALIGN(a->nla_len);
}

static void put32(uint16_t type, uint32_t v) { put(type, &v, 4); }

static void flush(void)
{
	struct sockaddr_nl to = { .nl_family = AF_NETLINK };

	if (sendto(sock, out, ((struct nlmsghdr *)out)->nlmsg_len, 0, (void *)&to, sizeof(to)) < 0)
		perror("netlink");
}

static void parse(struct nlmsghdr *n, struct nlattr **t, int max)
{
	char *p = (char *)NLMSG_DATA(n) + GENL_HDRLEN, *end = (char *)n + n->nlmsg_len;

	memset(t, 0, sizeof(*t) * (max + 1));
	while (p + NLA_HDRLEN <= end) {
		struct nlattr *a = (void *)p;

		if (a->nla_len < NLA_HDRLEN || p + a->nla_len > end)
			break;
		if ((a->nla_type & NLA_TYPE_MASK) <= max)
			t[a->nla_type & NLA_TYPE_MASK] = a;
		p += NLA_ALIGN(a->nla_len);
	}
}

#define DATA(a) ((void *)((char *)(a) + NLA_HDRLEN))

static void full(int fd, void *data, int len, int writing)
{
	for (int done = 0, r; done < len; done += r) {
		r = writing ? write(fd, (char *)data + done, len - done) : read(fd, (char *)data + done, len - done);
		if (r < 0 && errno == EINTR)
			r = 0;
		else if (r <= 0)
			exit(0);
	}
}

/* The second address of a radio is how the kernel finds it: 42:00:00:00:<n>:00 */
static void sent(struct nlmsghdr *n)
{
	struct nlattr *t[A_FREQ + 1];
	static uint8_t msg[2 + HEAD + 8192];

	parse(n, t, A_FREQ);
	if (!t[A_TRANSMITTER] || !t[A_FRAME] || !t[A_FLAGS] || !t[A_COOKIE] || !t[A_TX_INFO])
		return;

	uint8_t *from = DATA(t[A_TRANSMITTER]), *frame = DATA(t[A_FRAME]), *rates = DATA(t[A_TX_INFO]);
	uint16_t len = t[A_FRAME]->nla_len - NLA_HDRLEN, freq = t[A_FREQ] ? *(uint32_t *)DATA(t[A_FREQ]) : 0;
	uint32_t flags = *(uint32_t *)DATA(t[A_FLAGS]);

	if (len > 8192 || len < 10)
		return;
	msg[0] = (len + HEAD - 2) & 255, msg[1] = (len + HEAD - 2) >> 8;
	msg[2] = from[4], msg[3] = 0, msg[4] = 0, msg[5] = 0;
	msg[6] = freq & 255, msg[7] = freq >> 8;
	memcpy(msg + HEAD, frame, len);
	full(1, msg, HEAD + len, 1);

	/* received by the one it is for, at the first try */
	uint8_t tries[8] = { rates[0], 1, 255, 0, 255, 0, 255, 0 };

	if (!(frame[4] & 1) && !(flags & NO_ACK))
		flags |= STAT_ACK;
	begin(family, TX_INFO_FRAME);
	put(A_TRANSMITTER, from, 6);
	put32(A_FLAGS, flags);
	put32(A_SIGNAL, -50);
	put(A_COOKIE, DATA(t[A_COOKIE]), 8);
	put(A_TX_INFO, tries, sizeof(tries));
	flush();
}

static void received(void)
{
	static uint8_t msg[HEAD + 8192];
	uint8_t to[6] = { 0x42 };

	full(0, msg, 2, 0);
	int len = msg[0] | msg[1] << 8;

	if (len < HEAD - 2 || len > (int)sizeof(msg) - 2)
		exit(1);
	full(0, msg + 2, len, 0);
	to[4] = msg[2];
	begin(family, FRAME);
	put(A_RECEIVER, to, 6);
	put(A_FRAME, msg + HEAD, len + 2 - HEAD);
	put32(A_RX_RATE, msg[4]);
	put32(A_SIGNAL, -(int)msg[3]);
	put32(A_FREQ, msg[6] | msg[7] << 8);
	flush();
}

int main(int argc, char **argv)
{
	struct sockaddr_nl me = { .nl_family = AF_NETLINK };
	static char in[65536];
	int big = 8 << 20;

	sock = socket(AF_NETLINK, SOCK_RAW, NETLINK_GENERIC);
	bind(sock, (void *)&me, sizeof(me));
	setsockopt(sock, SOL_SOCKET, SO_RCVBUFFORCE, &big, sizeof(big));

	begin(GENL_ID_CTRL, CTRL_CMD_GETFAMILY);
	put(CTRL_ATTR_FAMILY_NAME, "MAC80211_HWSIM", 15);
	flush();
	if (recv(sock, in, sizeof(in), 0) > 0 && ((struct nlmsghdr *)in)->nlmsg_type == GENL_ID_CTRL) {
		struct nlattr *t[CTRL_ATTR_FAMILY_ID + 1];

		parse((void *)in, t, CTRL_ATTR_FAMILY_ID);
		family = *(uint16_t *)DATA(t[CTRL_ATTR_FAMILY_ID]);
	}
	if (!family) {
		fprintf(stderr, "no simulated radios\n");
		return 1;
	}
	for (int i = argc > 1 ? atoi(argv[1]) : 0; i > 0; i--) {
		begin(family, NEW_RADIO);
		flush();
	}
	begin(family, REGISTER);
	flush();

	struct pollfd fds[2] = { { .fd = sock, .events = POLLIN }, { .fd = 0, .events = POLLIN } };

	for (;;) {
		if (poll(fds, 2, -1) < 0)
			continue;
		if (fds[0].revents) {
			int len = recv(sock, in, sizeof(in), 0);

			for (struct nlmsghdr *n = (void *)in; len > 0 && NLMSG_OK(n, len); n = NLMSG_NEXT(n, len))
				if (n->nlmsg_type == family && ((struct genlmsghdr *)NLMSG_DATA(n))->cmd == FRAME)
					sent(n);
		}
		if (fds[1].revents)
			received();
	}
}
