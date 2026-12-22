# JMeter without its window, to run the plans. The window is only for writing them.
FROM eclipse-temurin:21-jre

# From Apache itself. The hash is that of its .sha512 file on 2026-12-21.
ARG VERSION=5.6.3
ARG SHA512=5978a1a35edb5a7d428e270564ff49d2b1b257a65e17a759d259a9283fc17093e522fe46f474a043864aea6910683486340706d745fcdf3db1505fd71e689083
ADD https://downloads.apache.org/jmeter/binaries/apache-jmeter-${VERSION}.tgz /tmp/jmeter.tgz
RUN echo "${SHA512}  /tmp/jmeter.tgz" | sha512sum -c - \
    && mkdir /opt/jmeter \
    && tar -xzf /tmp/jmeter.tgz -C /opt/jmeter --strip-components=1 \
    && rm /tmp/jmeter.tgz

WORKDIR /perf
ENV PATH="/opt/jmeter/bin:$PATH"
ENTRYPOINT ["sh", "/perf/run.sh"]
